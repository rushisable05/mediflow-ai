import crypto from 'crypto';
import { Router, Request, Response, NextFunction } from 'express';
import { StaffRole } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth, requireRole } from '../../middleware/auth';
import { doubleCsrfProtection } from '../../middleware/csrf';
import { validateBody } from '../../middleware/validate';
import { publicApiRateLimiter } from '../../middleware/rateLimit';

const router = Router();

const publicRegisterSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(100)
    .regex(/^[a-zA-Z\s.'-]+$/, 'Full name may only contain letters and spaces'),
  email: z.string().trim().email('Please enter a valid email address'),
  phone: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s-]/g, ''))
    .refine((v) => /^[0-9]{10}$/.test(v), 'Enter a valid 10-digit mobile number'),
  gender: z.string().trim().max(20).optional(),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  consentGiven: z.literal(true, {
    errorMap: () => ({ message: 'Consent is required to register.' }),
  }),
});

// Public Patient Quick-Registration (No account/password required)
router.post(
  '/public/register',
  publicApiRateLimiter,
  validateBody(publicRegisterSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof publicRegisterSchema>;
      const existing = await prisma.patient.findFirst({
        where: { OR: [{ email: data.email.toLowerCase() }, { phone: data.phone }] },
      });

      const dob = data.dateOfBirth ? new Date(`${data.dateOfBirth}T00:00:00.000Z`) : null;

      if (existing) {
        res.status(409).json({
          error: `You are already registered (Patient ID: ${existing.publicRef}). Duplicate registration is not allowed — please proceed to Book Appointment.`,
          publicRef: existing.publicRef,
        });
        return;
      }

      const created = await prisma.patient.create({
        data: {
          publicRef: `PAT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
          fullName: data.fullName,
          email: data.email.toLowerCase(),
          phone: data.phone,
          gender: data.gender ?? null,
          dateOfBirth: dob,
          consentGiven: true,
          consentAt: new Date(),
        },
        select: { publicRef: true, fullName: true, email: true, phone: true, gender: true },
      });

      res.status(201).json({ patient: created, alreadyRegistered: false });
    } catch (err) {
      next(err);
    }
  }
);

const publicHistorySchema = z.object({
  contact: z.string().trim().min(5).max(120),
  identifier: z.string().trim().min(4).max(40), // Patient ID (PAT-...) or Booking Ref (MF-...)
});

// Public Patient Portal History (No password required; verified via contact + Patient ID or Booking Ref)
router.post(
  '/public/history',
  publicApiRateLimiter,
  validateBody(publicHistorySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { contact, identifier } = req.body as z.infer<typeof publicHistorySchema>;
      const normalizedContact = contact.trim().toLowerCase();
      const normalizedPhone = contact.replace(/[\s-]/g, '');
      const normalizedId = identifier.trim().toUpperCase();

      const patient = await prisma.patient.findFirst({
        where: {
          AND: [
            { OR: [{ email: normalizedContact }, { phone: normalizedPhone }] },
            {
              OR: [
                { publicRef: normalizedId },
                { appointments: { some: { bookingReference: normalizedId } } },
              ],
            },
          ],
        },
        include: {
          appointments: {
            orderBy: [{ appointmentDate: 'desc' }, { startTime: 'desc' }],
            include: {
              doctor: {
                select: {
                  fullName: true,
                  doctorProfile: { select: { specialization: true } },
                },
              },
              consultation: { select: { id: true } },
            },
          },
          consultations: {
            orderBy: { createdAt: 'desc' },
            include: {
              appointment: {
                select: { bookingReference: true, appointmentDate: true, startTime: true },
              },
              doctor: {
                select: {
                  fullName: true,
                  doctorProfile: { select: { specialization: true } },
                },
              },
            },
          },
        },
      });

      if (!patient) {
        res.status(404).json({
          error: 'No matching patient record found. Please check your registered Email/Phone and Patient ID or Booking Reference.',
        });
        return;
      }

      const completedAppointments = patient.appointments.filter((a) => a.status === 'COMPLETED');
      const upcomingAppointments = patient.appointments.filter(
        (a) => a.status === 'CONFIRMED' || a.status === 'CHECKED_IN' || a.status === 'IN_PROGRESS'
      );
      const lastVisit = completedAppointments[0] || patient.appointments[0] || null;

      res.json({
        patient: {
          publicRef: patient.publicRef,
          fullName: patient.fullName,
          email: patient.email,
          phone: patient.phone,
          gender: patient.gender,
          dateOfBirth: patient.dateOfBirth ? patient.dateOfBirth.toISOString().slice(0, 10) : null,
          createdAt: patient.createdAt.toISOString().slice(0, 10),
        },
        stats: {
          totalVisits: patient.appointments.length,
          completedVisits: completedAppointments.length,
          upcomingVisits: upcomingAppointments.length,
          lastVisitDate: lastVisit ? lastVisit.appointmentDate.toISOString().slice(0, 10) : null,
        },
        appointments: patient.appointments.map((a) => ({
          id: a.id,
          bookingReference: a.bookingReference,
          appointmentDate: a.appointmentDate.toISOString().slice(0, 10),
          startTime: a.startTime,
          endTime: a.endTime,
          type: a.type,
          status: a.status,
          reason: a.reason,
          doctorName: a.doctor?.fullName ?? 'Clinic Doctor',
          doctorSpecialization: a.doctor?.doctorProfile?.specialization ?? null,
          hasConsultation: Boolean(a.consultation),
        })),
        consultations: patient.consultations.map((c) => ({
          id: c.id,
          bookingReference: c.appointment.bookingReference,
          visitDate: c.appointment.appointmentDate.toISOString().slice(0, 10),
          startTime: c.appointment.startTime,
          doctorName: c.doctor.fullName,
          specialization: c.doctor.doctorProfile?.specialization ?? null,
          chiefComplaint: c.chiefComplaint,
          diagnosis: c.diagnosis,
          prescription: c.prescription,
          clinicalNotes: c.clinicalNotes,
          followUpDate: c.followUpDate ? c.followUpDate.toISOString().slice(0, 10) : null,
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

router.use(requireAuth, requireRole(StaffRole.DOCTOR, StaffRole.RECEPTIONIST));

const walkInPatientSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(100)
    .regex(/^[a-zA-Z\s.'-]+$/, 'Full name may only contain letters and spaces'),
  email: z.string().trim().email('Please enter a valid email address'),
  phone: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s-]/g, ''))
    .refine((v) => /^[0-9]{10}$/.test(v), 'Enter a valid 10-digit mobile number'),
  gender: z.string().trim().max(20).optional(),
});

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const q = String(req.query.search || '').trim();
    const patients = await prisma.patient.findMany({
      where: q
        ? {
            OR: [
              { fullName: { contains: q, mode: 'insensitive' } },
              { phone: { contains: q } },
              { email: { contains: q, mode: 'insensitive' } },
            ],
          }
        : undefined,
      take: 50,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        publicRef: true,
        fullName: true,
        email: true,
        phone: true,
        gender: true,
        createdAt: true,
      },
    });
    res.json({ patients });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  doubleCsrfProtection,
  validateBody(walkInPatientSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof walkInPatientSchema>;
      const existing = await prisma.patient.findFirst({
        where: { OR: [{ email: data.email.toLowerCase() }, { phone: data.phone }] },
      });

      if (existing) {
        res.json({ patient: existing, existing: true });
        return;
      }

      const patient = await prisma.patient.create({
        data: {
          publicRef: `PAT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
          fullName: data.fullName,
          email: data.email.toLowerCase(),
          phone: data.phone,
          gender: data.gender ?? null,
          consentGiven: true,
          consentAt: new Date(),
        },
      });

      res.status(201).json({ patient, existing: false });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
