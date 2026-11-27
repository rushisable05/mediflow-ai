import { Router, Request, Response, NextFunction } from 'express';
import { StaffRole } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth, requireRole } from '../../middleware/auth';
import { doubleCsrfProtection } from '../../middleware/csrf';
import { validateBody } from '../../middleware/validate';
import { recordAuditLog } from '../../utils/audit';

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
    const consultations = await prisma.consultation.findMany({
      where: { patientId: String(req.params.patientId) },
      orderBy: { createdAt: 'desc' },
      include: {
        appointment: {
          select: { bookingReference: true, appointmentDate: true, startTime: true, type: true },
        },
      },
    });
    res.json({ consultations });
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

      res.status(201).json({ consultation });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
