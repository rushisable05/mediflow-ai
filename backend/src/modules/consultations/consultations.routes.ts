import { Router, Request, Response, NextFunction } from 'express';
import { AppointmentStatus, StaffRole } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth, requireRole } from '../../middleware/auth';
import { doubleCsrfProtection } from '../../middleware/csrf';
import { validateBody } from '../../middleware/validate';
import { recordAuditLog } from '../../utils/audit';
import { enqueueNotification } from '../../workers/queues';
import { generateFollowUpReminderMessage } from '../ai/ai.service';
import { buildPrescriptionPdfForAppointment } from './prescription-pdf.service';

const router = Router();

// Restricted medical records: strictly DOCTOR-only
router.use(requireAuth, requireRole(StaffRole.DOCTOR));

const consultationSchema = z.object({
  appointmentId: z.string().uuid(),
  chiefComplaint: z.string().trim().min(2).max(500),
  clinicalNotes: z.string().trim().min(2).max(5000),
  diagnosis: z.string().trim().max(500).optional(),
  prescription: z.string().trim().max(3000).optional(),
  followUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

router.get('/patient/:patientId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const patientId = String(req.params.patientId);
    const [patient, consultations, appointments] = await Promise.all([
      prisma.patient.findUnique({
        where: { id: patientId },
        select: {
          id: true,
          publicRef: true,
          fullName: true,
          phone: true,
          email: true,
          gender: true,
          dateOfBirth: true,
        },
      }),
      prisma.consultation.findMany({
        where: { patientId },
        orderBy: { createdAt: 'desc' },
        include: {
          appointment: {
            select: { bookingReference: true, appointmentDate: true, startTime: true, type: true },
          },
          doctor: {
            select: {
              fullName: true,
              doctorProfile: { select: { specialization: true } },
            },
          },
        },
      }),
      prisma.appointment.findMany({
        where: { patientId },
        orderBy: [{ appointmentDate: 'desc' }, { startTime: 'desc' }],
        select: {
          id: true,
          bookingReference: true,
          appointmentDate: true,
          startTime: true,
          type: true,
          status: true,
          reason: true,
          doctor: { select: { fullName: true } },
        },
      }),
    ]);
    res.json({ patient, consultations, appointments });
  } catch (err) {
    next(err);
  }
});

router.get('/:appointmentId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const consultation = await prisma.consultation.findUnique({
      where: { appointmentId: String(req.params.appointmentId) },
    });
    res.json({ consultation });
  } catch (err) {
    next(err);
  }
});

router.get('/:appointmentId/prescription.pdf', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const appointmentId = String(req.params.appointmentId);
    const pdf = await buildPrescriptionPdfForAppointment(appointmentId);
    if (!pdf) {
      res.status(404).json({ error: 'Consultation or prescription not found for this appointment' });
      return;
    }

    await recordAuditLog({
      actorUserId: req.session.user!.id,
      actorRole: StaffRole.DOCTOR,
      action: 'PRESCRIPTION_PDF_DOWNLOADED',
      resourceType: 'consultation',
      resourceId: pdf.consultationId,
      req,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="prescription-${pdf.bookingReference}.pdf"`);
    res.send(pdf.buffer);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  doubleCsrfProtection,
  validateBody(consultationSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof consultationSchema>;
      const appointment = await prisma.appointment.findUnique({
        where: { id: data.appointmentId },
        include: { patient: true },
      });

      if (!appointment) {
        res.status(404).json({ error: 'Appointment not found' });
        return;
      }

      const consultation = await prisma.consultation.upsert({
        where: { appointmentId: appointment.id },
        update: {
          chiefComplaint: data.chiefComplaint,
          clinicalNotes: data.clinicalNotes,
          diagnosis: data.diagnosis ?? null,
          prescription: data.prescription ?? null,
          followUpDate: data.followUpDate ? new Date(`${data.followUpDate}T00:00:00.000Z`) : null,
        },
        create: {
          appointmentId: appointment.id,
          patientId: appointment.patientId,
          doctorUserId: req.session.user!.id,
          chiefComplaint: data.chiefComplaint,
          clinicalNotes: data.clinicalNotes,
          diagnosis: data.diagnosis ?? null,
          prescription: data.prescription ?? null,
          followUpDate: data.followUpDate ? new Date(`${data.followUpDate}T00:00:00.000Z`) : null,
        },
      });

      await recordAuditLog({
        actorUserId: req.session.user!.id,
        actorRole: StaffRole.DOCTOR,
        action: 'CONSULTATION_SAVED',
        resourceType: 'consultation',
        resourceId: consultation.id,
        req,
      });

      if (appointment.status === AppointmentStatus.COMPLETED) {
        await enqueueNotification({
          eventType: 'APPOINTMENT_COMPLETED_THANK_YOU',
          patientId: appointment.patientId,
          appointmentId: appointment.id,
          email: appointment.patient.email,
          phone: appointment.patient.phone,
          fullName: appointment.patient.fullName,
          bookingReference: appointment.bookingReference,
          appointmentDate: appointment.appointmentDate.toISOString().slice(0, 10),
          startTime: appointment.startTime,
        });
      }

      if (data.followUpDate) {
        const reminder = await generateFollowUpReminderMessage({
          patientName: appointment.patient.fullName,
          doctorName: req.session.user!.fullName,
          followUpDate: data.followUpDate,
          chiefComplaint: data.chiefComplaint,
          diagnosis: data.diagnosis ?? null,
        });
        const reminderTargetMs =
          new Date(`${data.followUpDate}T09:00:00.000Z`).getTime() - 24 * 60 * 60 * 1000;
        const delayMs = Math.max(0, reminderTargetMs - Date.now());

        await enqueueNotification(
          {
            eventType: 'APPOINTMENT_REMINDER',
            patientId: appointment.patientId,
            appointmentId: appointment.id,
            email: appointment.patient.email,
            phone: appointment.patient.phone,
            fullName: appointment.patient.fullName,
            bookingReference: appointment.bookingReference,
            appointmentDate: data.followUpDate,
            customSubject: reminder.subject,
            customBody: reminder.body,
          },
          delayMs
        );
      }

      res.status(201).json({ consultation });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
