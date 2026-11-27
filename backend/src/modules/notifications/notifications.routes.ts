import { Router, Request, Response, NextFunction } from 'express';
import { StaffRole } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { requireAuth, requireRole } from '../../middleware/auth';

const router = Router();

// Staff: view email notification delivery status
router.get(
  '/',
  requireAuth,
  requireRole(StaffRole.DOCTOR, StaffRole.RECEPTIONIST),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const notifications = await prisma.notification.findMany({
        take: 100,
        orderBy: { createdAt: 'desc' },
        include: {
          patient: { select: { fullName: true, phone: true, email: true } },
        },
      });
      res.json({ notifications });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
