import { Router, Request, Response, NextFunction } from 'express';
import { AppointmentStatus, Prisma, QueueStatus, StaffRole } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth, requireRole } from '../../middleware/auth';
import { doubleCsrfProtection } from '../../middleware/csrf';
import { validateBody } from '../../middleware/validate';
import { enqueueNotification } from '../../workers/queues';

const router = Router();

function todayDateOnly(): Date {
  const iso = new Date().toISOString().slice(0, 10);
  return new Date(`${iso}T00:00:00.000Z`);
}

function formatToken(num: number): string {
  return `Q-${String(num).padStart(3, '0')}`;
}

const checkInSchema = z.object({
  patientId: z.string().uuid().optional(),
  appointmentId: z.string().uuid().optional(),
});

// Public live queue summary (token numbers only, no PII)
router.get('/public/status', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const queueDate = todayDateOnly();
    const entries = await prisma.queueEntry.findMany({
      where: { queueDate, status: { in: [QueueStatus.WAITING, QueueStatus.SERVING] } },
      orderBy: { tokenNumber: 'asc' },
      select: {
        tokenDisplay: true,
        status: true,
        position: true,
        estimatedWaitMinutes: true,
      },
    });
    const serving = entries.find((e) => e.status === QueueStatus.SERVING) ?? null;
    const waiting = entries.filter((e) => e.status === QueueStatus.WAITING);
    res.json({ serving, waitingCount: waiting.length, waiting });
  } catch (err) {
    next(err);
  }
});

router.use(requireAuth, requireRole(StaffRole.DOCTOR, StaffRole.RECEPTIONIST));

router.get('/today', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const queueDate = todayDateOnly();
    const includeArchived = req.query.includeArchived === 'true';
    const cutoff = new Date(Date.now() - 10 * 60 * 1000);

    const entries = await prisma.queueEntry.findMany({
      where: includeArchived
        ? { queueDate }
        : {
            queueDate,
            OR: [
              { status: { in: [QueueStatus.WAITING, QueueStatus.SERVING] } },
              { updatedAt: { gte: cutoff } },
            ],
          },
      orderBy: { tokenNumber: 'asc' },
      include: {
        patient: { select: { id: true, fullName: true, phone: true } },
        appointment: { select: { bookingReference: true, startTime: true, type: true } },
      },
    });
    res.json({ entries });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/check-in',
  doubleCsrfProtection,
  validateBody(checkInSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { patientId, appointmentId } = req.body as z.infer<typeof checkInSchema>;
      if (!patientId && !appointmentId) {
        res.status(400).json({ error: 'Provide either patientId or appointmentId' });
        return;
      }

      const queueDate = todayDateOnly();
      const doctorProfile = await prisma.doctorProfile.findFirst();
      const avgMinutes = doctorProfile?.avgConsultationMinutes ?? 15;

      const created = await prisma.$transaction(
        async (tx) => {
          let resolvedPatientId = patientId;
          if (appointmentId) {
            const appt = await tx.appointment.findUnique({ where: { id: appointmentId } });
            if (!appt) {
              throw Object.assign(new Error('Appointment not found'), { statusCode: 404 });
            }
            resolvedPatientId = appt.patientId;
            await tx.appointment.update({
              where: { id: appointmentId },
              data: { status: AppointmentStatus.CHECKED_IN },
            });
          }

          const lastEntry = await tx.queueEntry.findFirst({
            where: { queueDate },
            orderBy: { tokenNumber: 'desc' },
          });

          const nextTokenNum = (lastEntry?.tokenNumber ?? 0) + 1;
          const waitingCount = await tx.queueEntry.count({
            where: { queueDate, status: QueueStatus.WAITING },
          });

          return tx.queueEntry.create({
            data: {
              queueDate,
              tokenNumber: nextTokenNum,
              tokenDisplay: formatToken(nextTokenNum),
              patientId: resolvedPatientId!,
              appointmentId: appointmentId ?? null,
              status: QueueStatus.WAITING,
              position: waitingCount + 1,
              estimatedWaitMinutes: waitingCount * avgMinutes,
            },
            include: {
              patient: { select: { fullName: true, phone: true, email: true } },
            },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
      );

      res.status(201).json({ entry: created });
    } catch (err) {
      if ((err as { statusCode?: number }).statusCode === 404) {
        res.status(404).json({ error: (err as Error).message });
        return;
      }
      next(err);
    }
  }
);

router.post(
  '/call-next',
  doubleCsrfProtection,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const queueDate = todayDateOnly();

      // Complete any currently serving entry
      await prisma.queueEntry.updateMany({
        where: { queueDate, status: QueueStatus.SERVING },
        data: { status: QueueStatus.COMPLETED, completedAt: new Date() },
      });

      const nextWaiting = await prisma.queueEntry.findFirst({
        where: { queueDate, status: QueueStatus.WAITING },
        orderBy: { tokenNumber: 'asc' },
        include: { patient: true },
      });

      if (!nextWaiting) {
        res.json({ serving: null, message: 'No patients waiting in queue' });
        return;
      }

      const serving = await prisma.queueEntry.update({
        where: { id: nextWaiting.id },
        data: { status: QueueStatus.SERVING, calledAt: new Date(), position: 0, estimatedWaitMinutes: 0 },
        include: { patient: { select: { id: true, fullName: true, phone: true, email: true } } },
      });

      // Recalculate waiting positions
      const remaining = await prisma.queueEntry.findMany({
        where: { queueDate, status: QueueStatus.WAITING },
        orderBy: { tokenNumber: 'asc' },
      });
      const avgMinutes = (await prisma.doctorProfile.findFirst())?.avgConsultationMinutes ?? 15;
      for (let i = 0; i < remaining.length; i++) {
        await prisma.queueEntry.update({
          where: { id: remaining[i].id },
          data: { position: i + 1, estimatedWaitMinutes: i * avgMinutes },
        });
      }

      await enqueueNotification({
        patientId: serving.patient.id,
        eventType: 'QUEUE_TURN_ALERT',
        email: serving.patient.email,
        phone: serving.patient.phone,
        fullName: serving.patient.fullName,
        tokenDisplay: serving.tokenDisplay,
      });

      res.json({ serving });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/status',
  doubleCsrfProtection,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const { status } = req.body as { status: QueueStatus };
      if (!Object.values(QueueStatus).includes(status)) {
        res.status(400).json({ error: 'Invalid queue status' });
        return;
      }

      const updated = await prisma.queueEntry.update({
        where: { id },
        data: {
          status,
          completedAt: status === QueueStatus.COMPLETED ? new Date() : undefined,
        },
      });
      res.json({ entry: updated });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
