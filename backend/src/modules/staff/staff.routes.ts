import { Router, Request, Response, NextFunction } from 'express';
import argon2 from 'argon2';
import { StaffRole } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth, requireRole } from '../../middleware/auth';
import { doubleCsrfProtection } from '../../middleware/csrf';
import { validateBody } from '../../middleware/validate';
import { recordAuditLog } from '../../utils/audit';

const router = Router();

// All staff management endpoints are strictly DOCTOR-only
router.use(requireAuth, requireRole(StaffRole.DOCTOR));

const createReceptionistSchema = z.object({
  userId: z
    .string()
    .trim()
    .min(3)
    .max(30)
    .regex(/^[A-Za-z0-9_-]+$/, 'User ID may only contain letters, numbers, - and _'),
  fullName: z.string().trim().min(2).max(100),
  email: z.string().email().optional(),
  temporaryPassword: z.string().min(8).max(128),
});

const statusSchema = z.object({
  isActive: z.boolean(),
});

const resetPasswordSchema = z.object({
  temporaryPassword: z.string().min(8).max(128),
});

router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const staff = await prisma.user.findMany({
      select: {
        id: true,
        userId: true,
        fullName: true,
        email: true,
        role: true,
        isActive: true,
        mustChangePassword: true,
        failedLoginAttempts: true,
        lastLoginAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    });
    res.json({ staff });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/receptionists',
  doubleCsrfProtection,
  validateBody(createReceptionistSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId, fullName, email, temporaryPassword } = req.body as z.infer<
        typeof createReceptionistSchema
      >;

      const existing = await prisma.user.findUnique({ where: { userId } });
      if (existing) {
        res.status(409).json({ error: `User ID "${userId}" is already assigned` });
        return;
      }

      const passwordHash = await argon2.hash(temporaryPassword, { type: argon2.argon2id });
      const created = await prisma.user.create({
        data: {
          userId,
          fullName,
          email: email ?? null,
          passwordHash,
          role: StaffRole.RECEPTIONIST,
          isActive: true,
          mustChangePassword: true,
          createdById: req.session.user!.id,
        },
        select: {
          id: true,
          userId: true,
          fullName: true,
          email: true,
          role: true,
          isActive: true,
          mustChangePassword: true,
          createdAt: true,
        },
      });

      await recordAuditLog({
        actorUserId: req.session.user!.id,
        actorRole: StaffRole.DOCTOR,
        action: 'RECEPTIONIST_CREATED',
        resourceType: 'user',
        resourceId: created.id,
        req,
        metadata: { userId: created.userId },
      });

      res.status(201).json({ receptionist: created });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/status',
  doubleCsrfProtection,
  validateBody(statusSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const { isActive } = req.body as z.infer<typeof statusSchema>;

      if (id === req.session.user!.id) {
        res.status(400).json({ error: 'Cannot deactivate your own doctor account' });
        return;
      }

      const updated = await prisma.user.update({
        where: { id },
        data: { isActive },
        select: { id: true, userId: true, fullName: true, role: true, isActive: true },
      });

      await recordAuditLog({
        actorUserId: req.session.user!.id,
        actorRole: StaffRole.DOCTOR,
        action: isActive ? 'STAFF_ACTIVATED' : 'STAFF_DEACTIVATED',
        resourceType: 'user',
        resourceId: updated.id,
        req,
        metadata: { userId: updated.userId },
      });

      res.json({ staff: updated });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/reset-password',
  doubleCsrfProtection,
  validateBody(resetPasswordSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const { temporaryPassword } = req.body as z.infer<typeof resetPasswordSchema>;
      const passwordHash = await argon2.hash(temporaryPassword, { type: argon2.argon2id });

      const updated = await prisma.user.update({
        where: { id },
        data: {
          passwordHash,
          mustChangePassword: true,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
        select: { id: true, userId: true },
      });

      await recordAuditLog({
        actorUserId: req.session.user!.id,
        actorRole: StaffRole.DOCTOR,
        action: 'STAFF_PASSWORD_RESET',
        resourceType: 'user',
        resourceId: updated.id,
        req,
        metadata: { targetUserId: updated.userId },
      });

      res.json({ message: `Temporary password reset for ${updated.userId}` });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/audit-logs', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const logs = await prisma.auditLog.findMany({
      take: 100,
      orderBy: { createdAt: 'desc' },
      include: {
        actor: {
          select: { userId: true, fullName: true, role: true },
        },
      },
    });
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});

export default router;
