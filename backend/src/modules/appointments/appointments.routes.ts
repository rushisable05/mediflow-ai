import crypto from 'crypto';
import { Router, Request, Response, NextFunction } from 'express';
import {
  ActorType,
  AppointmentStatus,
  AppointmentType,
  BookedVia,
  Prisma,
  StaffRole,
} from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth, requireRole } from '../../middleware/auth';
import { doubleCsrfProtection } from '../../middleware/csrf';
import { bookingRateLimiter, publicApiRateLimiter } from '../../middleware/rateLimit';
import { validateBody } from '../../middleware/validate';
import { getAvailableSlotsForDate, minutesToTime, timeToMinutes } from './slots.service';
import { enqueueNotification } from '../../workers/queues';
import { buildPrescriptionPdfForAppointment } from '../consultations/prescription-pdf.service';

const router = Router();

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function generateBookingReference(): string {
  const year = new Date().getFullYear();
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `MF-${year}-${rand}`;
}

const publicBookSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(100, 'Full name cannot exceed 100 characters')
    .regex(/^[a-zA-Z\s.'-]+$/, 'Full name may only contain letters and spaces'),
  email: z.string().trim().email('Please enter a valid email address'),
  phone: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s-]/g, ''))
    .refine((v) => /^[0-9]{10}$/.test(v), 'Enter a valid 10-digit mobile number'),
  appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format (YYYY-MM-DD)'),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Invalid time slot format'),
  type: z.nativeEnum(AppointmentType).default(AppointmentType.IN_PERSON),
  doctorId: z.string().uuid().optional(),
  reason: z.string().trim().max(500, 'Reason cannot exceed 500 characters').optional(),
  consentGiven: z.literal(true, {
    errorMap: () => ({ message: 'Consent is required to process your booking.' }),
  }),
  bookedVia: z.nativeEnum(BookedVia).optional().default(BookedVia.WEB),
});

const lookupSchema = z.object({
  bookingReference: z.string().trim().min(6).max(30),
  contact: z.string().trim().min(5).max(120),
});

const cancelSchema = z.object({
  bookingReference: z.string().trim().min(6).max(30),
  contact: z.string().trim().min(5).max(120).optional(),
  accessToken: z.string().trim().optional(),
  reason: z.string().trim().max(300).optional(),
});

const rescheduleSchema = z.object({
  bookingReference: z.string().trim().min(6).max(30),
  contact: z.string().trim().min(5).max(120).optional(),
  accessToken: z.string().trim().optional(),
  newDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  newStartTime: z.string().regex(/^\d{2}:\d{2}$/),
});

// ==========================================
// PUBLIC PATIENT ENDPOINTS (NO LOGIN)
// ==========================================

router.get(
  '/public/slots',
  publicApiRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const date = String(req.query.date || '');
      const doctorId = req.query.doctorId ? String(req.query.doctorId) : undefined;
      const result = await getAvailableSlotsForDate(date, doctorId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/public/book',
  bookingRateLimiter,
  validateBody(publicBookSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof publicBookSchema>;
      const targetDate = new Date(`${data.appointmentDate}T00:00:00.000Z`);
      const accessToken = crypto.randomBytes(24).toString('hex');
      const accessTokenHash = hashToken(accessToken);
      const bookingReference = generateBookingReference();

      // Pre-check slot rules outside transaction for clear error messages
      const availability = await getAvailableSlotsForDate(data.appointmentDate, data.doctorId);
      if (!availability.available) {
        res.status(400).json({ error: availability.reason || 'Date unavailable' });
        return;
      }

      const matchingSlot = availability.slots.find((s) => s.startTime === data.startTime);
      if (!matchingSlot) {
        res.status(409).json({ error: 'Selected time slot is no longer available' });
        return;
      }

      const created = await prisma.$transaction(
        async (tx) => {
          // Double-check active booking inside SERIALIZABLE transaction
          const conflict = await tx.appointment.findFirst({
            where: {
              appointmentDate: targetDate,
              doctorUserId: availability.doctorUserId,
              startTime: data.startTime,
              status: {
                notIn: [AppointmentStatus.CANCELLED, AppointmentStatus.RESCHEDULED],
              },
            },
          });

          if (conflict) {
            throw Object.assign(new Error('Selected slot was just booked by another patient.'), {
              statusCode: 409,
            });
          }

          // Patient must be registered before booking an appointment
          const existingPatient = await tx.patient.findFirst({
            where: {
              email: data.email.toLowerCase(),
              phone: data.phone,
            },
          });

          if (!existingPatient) {
            throw Object.assign(
              new Error(
                'Patient registration is required before booking. Please register first with your email and mobile number.'
              ),
              { statusCode: 403 }
            );
          }

          const activeStatuses = [
            AppointmentStatus.CONFIRMED,
            AppointmentStatus.CHECKED_IN,
            AppointmentStatus.IN_PROGRESS,
          ];
          const sameDayActive = await tx.appointment.findFirst({
            where: {
              patientId: existingPatient.id,
              appointmentDate: targetDate,
              status: { in: activeStatuses },
            },
          });
          if (sameDayActive) {
            throw Object.assign(
              new Error('You already have an active appointment on this date.'),
              { statusCode: 409 }
            );
          }

          const upcomingActiveCount = await tx.appointment.count({
            where: {
              patientId: existingPatient.id,
              appointmentDate: { gte: new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`) },
              status: { in: activeStatuses },
            },
          });
          if (upcomingActiveCount >= 2) {
            throw Object.assign(
              new Error('Maximum 2 active upcoming appointments allowed per patient.'),
              { statusCode: 409 }
            );
          }

          const patient = await tx.patient.update({
            where: { id: existingPatient.id },
            data: {
              fullName: data.fullName,
              consentGiven: true,
              consentAt: new Date(),
            },
          });

          const appointment = await tx.appointment.create({
            data: {
              bookingReference,
              accessTokenHash,
              patientId: patient.id,
              doctorUserId: availability.doctorUserId ?? null,
              appointmentDate: targetDate,
              startTime: matchingSlot.startTime,
              endTime: matchingSlot.endTime,
              type: data.type,
              status: AppointmentStatus.CONFIRMED,
              reason: data.reason ?? null,
              bookedVia: data.bookedVia,
            },
          });

          await tx.appointmentLog.create({
            data: {
              appointmentId: appointment.id,
              previousStatus: null,
              newStatus: AppointmentStatus.CONFIRMED,
              changedByType: ActorType.PATIENT,
              note: 'Booked via public patient portal',
            },
          });

          let videoSession = null;
          if (data.type === AppointmentType.VIDEO) {
            const roomName = `mediflow-${crypto.randomBytes(8).toString('hex')}`;
            videoSession = await tx.videoSession.create({
              data: {
                appointmentId: appointment.id,
                provider: 'JITSI',
                roomName,
                doctorJoinToken: crypto.randomBytes(16).toString('hex'),
                patientJoinToken: crypto.randomBytes(16).toString('hex'),
                recordingEnabled: false,
              },
            });
          }

          return { appointment, patient, videoSession };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
      );

      // Enqueue confirmation notifications (Email + WhatsApp)
      await enqueueNotification({
        patientId: created.patient.id,
        appointmentId: created.appointment.id,
        eventType: 'BOOKING_CONFIRMATION',
        email: created.patient.email,
        phone: created.patient.phone,
        fullName: created.patient.fullName,
        bookingReference: created.appointment.bookingReference,
        appointmentDate: data.appointmentDate,
        startTime: data.startTime,
        videoJoinToken: created.videoSession?.patientJoinToken,
        videoRoomName: created.videoSession?.roomName,
      });

      res.status(201).json({
        bookingReference: created.appointment.bookingReference,
        accessToken,
        appointment: {
          bookingReference: created.appointment.bookingReference,
          appointmentDate: data.appointmentDate,
          startTime: created.appointment.startTime,
          endTime: created.appointment.endTime,
          type: created.appointment.type,
          status: created.appointment.status,
          patientName: created.patient.fullName,
          videoJoinToken: created.videoSession?.patientJoinToken ?? null,
        },
      });
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode;
      if (statusCode === 409 || statusCode === 403) {
        res.status(statusCode).json({ error: (err as Error).message });
        return;
      }
      // Prisma serialization or unique constraint conflict
      if ((err as { code?: string }).code === 'P2002' || (err as { code?: string }).code === 'P2034') {
        res.status(409).json({ error: 'Selected slot is no longer available' });
        return;
      }
      next(err);
    }
  }
);

router.post(
  '/public/lookup',
  publicApiRateLimiter,
  validateBody(lookupSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { bookingReference, contact } = req.body as z.infer<typeof lookupSchema>;
      const appointment = await prisma.appointment.findUnique({
        where: { bookingReference },
        include: {
          patient: true,
          doctor: {
            select: {
              id: true,
              fullName: true,
              doctorProfile: { select: { specialization: true } },
            },
          },
          videoSession: { select: { patientJoinToken: true, status: true } },
          consultation: { select: { id: true } },
        },
      });

      if (
        !appointment ||
        (appointment.patient.email.toLowerCase() !== contact.toLowerCase() &&
          appointment.patient.phone !== contact)
      ) {
        res.status(404).json({ error: 'Appointment not found or contact details do not match' });
        return;
      }

      res.json({
        appointment: {
          bookingReference: appointment.bookingReference,
          appointmentDate: appointment.appointmentDate.toISOString().slice(0, 10),
          startTime: appointment.startTime,
          endTime: appointment.endTime,
          type: appointment.type,
          status: appointment.status,
          reason: appointment.reason,
          patientName: appointment.patient.fullName,
          doctorId: appointment.doctor?.id ?? null,
          doctorName: appointment.doctor?.fullName ?? null,
          doctorSpecialization: appointment.doctor?.doctorProfile?.specialization ?? null,
          videoJoinToken: appointment.videoSession?.patientJoinToken ?? null,
          hasConsultation: Boolean(appointment.consultation),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

const publicPrescriptionSchema = z.object({
  bookingReference: z.string().trim().min(6).max(30),
  contact: z.string().trim().min(5).max(120).optional(),
  accessToken: z.string().trim().optional(),
});

router.post(
  '/public/prescription.pdf',
  publicApiRateLimiter,
  validateBody(publicPrescriptionSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { bookingReference, contact, accessToken } = req.body as z.infer<
        typeof publicPrescriptionSchema
      >;
      const appointment = await prisma.appointment.findUnique({
        where: { bookingReference },
        include: { patient: true },
      });

      if (!appointment) {
        res.status(404).json({ error: 'Appointment not found' });
        return;
      }

      const tokenOk = accessToken && hashToken(accessToken) === appointment.accessTokenHash;
      const contactOk =
        contact &&
        (appointment.patient.email.toLowerCase() === contact.toLowerCase() ||
          appointment.patient.phone === contact);

      if (!tokenOk && !contactOk) {
        res.status(403).json({ error: 'Verification failed for this booking reference' });
        return;
      }

      const pdf = await buildPrescriptionPdfForAppointment(appointment.id);
      if (!pdf) {
        res.status(404).json({ error: 'Prescription is not available yet for this appointment' });
        return;
      }

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="prescription-${pdf.bookingReference}.pdf"`);
      res.send(pdf.buffer);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/public/cancel',
  publicApiRateLimiter,
  validateBody(cancelSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { bookingReference, contact, accessToken, reason } = req.body as z.infer<
        typeof cancelSchema
      >;
      const appointment = await prisma.appointment.findUnique({
        where: { bookingReference },
        include: { patient: true },
      });

      if (!appointment) {
        res.status(404).json({ error: 'Appointment not found' });
        return;
      }

      const tokenOk = accessToken && hashToken(accessToken) === appointment.accessTokenHash;
      const contactOk =
        contact &&
        (appointment.patient.email.toLowerCase() === contact.toLowerCase() ||
          appointment.patient.phone === contact);

      if (!tokenOk && !contactOk) {
        res.status(403).json({ error: 'Verification failed for this booking reference' });
        return;
      }

      if (appointment.status === AppointmentStatus.CANCELLED) {
        res.status(400).json({ error: 'Appointment is already cancelled' });
        return;
      }

      const updated = await prisma.appointment.update({
        where: { id: appointment.id },
        data: { status: AppointmentStatus.CANCELLED },
      });

      await prisma.appointmentLog.create({
        data: {
          appointmentId: appointment.id,
          previousStatus: appointment.status,
          newStatus: AppointmentStatus.CANCELLED,
          changedByType: ActorType.PATIENT,
          note: reason || 'Cancelled by patient',
        },
      });

      await enqueueNotification({
        patientId: appointment.patientId,
        appointmentId: appointment.id,
        eventType: 'BOOKING_CANCELLED',
        email: appointment.patient.email,
        phone: appointment.patient.phone,
        fullName: appointment.patient.fullName,
        bookingReference: appointment.bookingReference,
        appointmentDate: appointment.appointmentDate.toISOString().slice(0, 10),
        startTime: appointment.startTime,
      });

      res.json({ status: updated.status, bookingReference: updated.bookingReference });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/public/reschedule',
  publicApiRateLimiter,
  validateBody(rescheduleSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { bookingReference, contact, accessToken, newDate, newStartTime } =
        req.body as z.infer<typeof rescheduleSchema>;

      const appointment = await prisma.appointment.findUnique({
        where: { bookingReference },
        include: { patient: true },
      });

      if (!appointment) {
        res.status(404).json({ error: 'Appointment not found' });
        return;
      }

      const tokenOk = accessToken && hashToken(accessToken) === appointment.accessTokenHash;
      const contactOk =
        contact &&
        (appointment.patient.email.toLowerCase() === contact.toLowerCase() ||
          appointment.patient.phone === contact);

      if (!tokenOk && !contactOk) {
        res.status(403).json({ error: 'Verification failed for this booking reference' });
        return;
      }

      const availability = await getAvailableSlotsForDate(
        newDate,
        appointment.doctorUserId ?? undefined
      );
      const matchingSlot = availability.slots.find((s) => s.startTime === newStartTime);
      if (!availability.available || !matchingSlot) {
        res.status(409).json({ error: 'Requested new slot is not available' });
        return;
      }

      const targetDate = new Date(`${newDate}T00:00:00.000Z`);

      const updated = await prisma.$transaction(
        async (tx) => {
          const conflict = await tx.appointment.findFirst({
            where: {
              id: { not: appointment.id },
              doctorUserId: appointment.doctorUserId,
              appointmentDate: targetDate,
              startTime: newStartTime,
              status: {
                notIn: [AppointmentStatus.CANCELLED, AppointmentStatus.RESCHEDULED],
              },
            },
          });

          if (conflict) {
            throw Object.assign(new Error('Requested new slot was just booked.'), {
              statusCode: 409,
            });
          }

          const resched = await tx.appointment.update({
            where: { id: appointment.id },
            data: {
              appointmentDate: targetDate,
              startTime: matchingSlot.startTime,
              endTime: matchingSlot.endTime,
              status: AppointmentStatus.CONFIRMED,
            },
          });

          await tx.appointmentLog.create({
            data: {
              appointmentId: appointment.id,
              previousStatus: appointment.status,
              newStatus: AppointmentStatus.CONFIRMED,
              changedByType: ActorType.PATIENT,
              note: `Rescheduled to ${newDate} ${newStartTime}`,
            },
          });

          return resched;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
      );

      await enqueueNotification({
        patientId: appointment.patientId,
        appointmentId: appointment.id,
        eventType: 'BOOKING_RESCHEDULED',
        email: appointment.patient.email,
        phone: appointment.patient.phone,
        fullName: appointment.patient.fullName,
        bookingReference: appointment.bookingReference,
        appointmentDate: newDate,
        startTime: newStartTime,
      });

      res.json({
        bookingReference: updated.bookingReference,
        appointmentDate: newDate,
        startTime: updated.startTime,
        endTime: updated.endTime,
        status: updated.status,
      });
    } catch (err) {
      if ((err as { statusCode?: number }).statusCode === 409) {
        res.status(409).json({ error: (err as Error).message });
        return;
      }
      next(err);
    }
  }
);

// ==========================================
// STAFF APPOINTMENT ENDPOINTS
// ==========================================

router.get(
  '/',
  requireAuth,
  requireRole(StaffRole.DOCTOR, StaffRole.RECEPTIONIST),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const dateStr = req.query.date ? String(req.query.date) : undefined;
      const includeArchived = req.query.includeArchived === 'true';
      const where: Prisma.AppointmentWhereInput = {};
      if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        where.appointmentDate = new Date(`${dateStr}T00:00:00.000Z`);
      }
      if (req.session.user?.role === StaffRole.DOCTOR && req.query.allDoctors !== 'true') {
        where.OR = where.OR; // keep existing OR if any, scope doctor via AND
        where.AND = [{ OR: [{ doctorUserId: req.session.user.id }, { doctorUserId: null }] }];
      }

      if (!includeArchived) {
        const cutoff = new Date(Date.now() - 10 * 60 * 1000); // 10 minutes
        where.OR = [
          { status: { notIn: [AppointmentStatus.COMPLETED, AppointmentStatus.CANCELLED] } },
          { updatedAt: { gte: cutoff } },
        ];
      }

      const appointments = await prisma.appointment.findMany({
        where,
        orderBy: [{ appointmentDate: 'asc' }, { startTime: 'asc' }],
        include: {
          patient: {
            select: { id: true, publicRef: true, fullName: true, email: true, phone: true },
          },
          doctor: {
            select: { id: true, fullName: true },
          },
          videoSession: {
            select: { roomName: true, doctorJoinToken: true, status: true },
          },
          consultation: req.session.user?.role === StaffRole.DOCTOR ? { select: { id: true } } : false,
        },
      });

      res.json({ appointments });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/status',
  requireAuth,
  requireRole(StaffRole.DOCTOR, StaffRole.RECEPTIONIST),
  doubleCsrfProtection,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const { status, note } = req.body as { status: AppointmentStatus; note?: string };
      if (!Object.values(AppointmentStatus).includes(status)) {
        res.status(400).json({ error: 'Invalid appointment status' });
        return;
      }

      const existing = await prisma.appointment.findUnique({
        where: { id },
        include: { patient: true },
      });
      if (!existing) {
        res.status(404).json({ error: 'Appointment not found' });
        return;
      }

      const updated = await prisma.appointment.update({
        where: { id },
        data: { status },
      });

      await prisma.appointmentLog.create({
        data: {
          appointmentId: id,
          previousStatus: existing.status,
          newStatus: status,
          changedByType:
            req.session.user!.role === StaffRole.DOCTOR
              ? ActorType.DOCTOR
              : ActorType.RECEPTIONIST,
          changedByUserId: req.session.user!.id,
          note: note ?? null,
        },
      });

      if (
        status === AppointmentStatus.COMPLETED &&
        existing.status !== AppointmentStatus.COMPLETED
      ) {
        await enqueueNotification({
          patientId: existing.patient.id,
          appointmentId: existing.id,
          eventType: 'APPOINTMENT_COMPLETED_THANK_YOU',
          email: existing.patient.email,
          phone: existing.patient.phone,
          fullName: existing.patient.fullName,
          bookingReference: existing.bookingReference,
          appointmentDate: existing.appointmentDate.toISOString().slice(0, 10),
          startTime: existing.startTime,
        });
      }

      res.json({ appointment: updated });
    } catch (err) {
      next(err);
    }
  }
);

// Helper used by walk-in booking if needed
export function computeEndTime(startTime: string, durationMinutes: number): string {
  return minutesToTime(timeToMinutes(startTime) + durationMinutes);
}

export default router;
