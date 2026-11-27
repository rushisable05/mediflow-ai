import { Router, Request, Response, NextFunction } from 'express';
import { StaffRole, VideoSessionStatus } from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { requireAuth, requireRole } from '../../middleware/auth';
import { doubleCsrfProtection } from '../../middleware/csrf';

const router = Router();

// Public patient join info (validated via bookingReference + patientJoinToken)
router.get('/public/join', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const bookingReference = String(req.query.ref || '').trim();
    const token = String(req.query.token || '').trim();

    if (!bookingReference || !token) {
      res.status(400).json({ error: 'Booking reference and join token are required' });
      return;
    }

    const appointment = await prisma.appointment.findUnique({
      where: { bookingReference },
      include: { videoSession: true, patient: { select: { fullName: true } } },
    });

    if (!appointment?.videoSession || appointment.videoSession.patientJoinToken !== token) {
      res.status(403).json({ error: 'Invalid or unauthorized video consultation link' });
      return;
    }

    res.json({
      provider: 'JITSI',
      jitsiDomain: env.JITSI_DOMAIN,
      roomName: appointment.videoSession.roomName,
      displayName: appointment.patient.fullName,
      recordingEnabled: appointment.videoSession.recordingEnabled,
      status: appointment.videoSession.status,
      appointmentDate: appointment.appointmentDate.toISOString().slice(0, 10),
      startTime: appointment.startTime,
    });
  } catch (err) {
    next(err);
  }
});

// Doctor-only video session controls
router.get(
  '/doctor/:appointmentId',
  requireAuth,
  requireRole(StaffRole.DOCTOR),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const session = await prisma.videoSession.findUnique({
        where: { appointmentId: String(req.params.appointmentId) },
        include: {
          appointment: {
            include: { patient: { select: { fullName: true } } },
          },
        },
      });

      if (!session) {
        res.status(404).json({ error: 'Video session not found for this appointment' });
        return;
      }

      res.json({
        provider: 'JITSI',
        jitsiDomain: env.JITSI_DOMAIN,
        roomName: session.roomName,
        displayName: req.session.user!.fullName,
        recordingEnabled: session.recordingEnabled,
        status: session.status,
        patientName: session.appointment.patient.fullName,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/doctor/:appointmentId/start',
  requireAuth,
  requireRole(StaffRole.DOCTOR),
  doubleCsrfProtection,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const session = await prisma.videoSession.update({
        where: { appointmentId: String(req.params.appointmentId) },
        data: { status: VideoSessionStatus.ACTIVE, startedAt: new Date() },
      });
      res.json({ session });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/doctor/:appointmentId/end',
  requireAuth,
  requireRole(StaffRole.DOCTOR),
  doubleCsrfProtection,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const session = await prisma.videoSession.update({
        where: { appointmentId: String(req.params.appointmentId) },
        data: { status: VideoSessionStatus.ENDED, endedAt: new Date() },
      });
      res.json({ session });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
