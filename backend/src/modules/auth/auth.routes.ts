import { Router, Request, Response, NextFunction } from 'express';
import argon2 from 'argon2';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { loginRateLimiter } from '../../middleware/rateLimit';
import { validateBody } from '../../middleware/validate';
import { doubleCsrfProtection, generateCsrfToken } from '../../middleware/csrf';
import { recordAuditLog } from '../../utils/audit';

const router = Router();

const loginSchema = z.object({
  userId: z.string().trim().min(3).max(50),
  password: z.string().min(6).max(128),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(6).max(128),
  newPassword: z.string().min(8).max(128),
});

router.get('/csrf-token', (req: Request, res: Response) => {
  const csrfToken = generateCsrfToken(req, res);
  res.json({ csrfToken });
});

router.post(
  '/login',
  loginRateLimiter,
  validateBody(loginSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId, password } = req.body as z.infer<typeof loginSchema>;
      const user = await prisma.user.findUnique({ where: { userId } });

      if (!user) {
        await recordAuditLog({
          action: 'LOGIN_FAILED',
          resourceType: 'auth',
          req,
          metadata: { userId, reason: 'USER_NOT_FOUND' },
        });
        res.status(401).json({ error: 'Invalid User ID or password' });
        return;
      }

      if (!user.isActive) {
        await recordAuditLog({
          actorUserId: user.id,
          actorRole: user.role,
          action: 'LOGIN_FAILED',
          resourceType: 'auth',
          req,
          metadata: { userId, reason: 'ACCOUNT_INACTIVE' },
        });
        res.status(403).json({ error: 'Account is deactivated. Contact the doctor.' });
        return;
      }

      if (user.lockedUntil && user.lockedUntil > new Date()) {
        res.status(429).json({
          error: 'Account temporarily locked due to multiple failed login attempts. Try again later.',
        });
        return;
      }

      const validPassword = await argon2.verify(user.passwordHash, password);
      if (!validPassword) {
        const attempts = user.failedLoginAttempts + 1;
        const lockUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;

        await prisma.user.update({
          where: { id: user.id },
          data: {
            failedLoginAttempts: attempts,
            lockedUntil: lockUntil,
          },
        });

        await recordAuditLog({
          actorUserId: user.id,
          actorRole: user.role,
          action: 'LOGIN_FAILED',
          resourceType: 'auth',
          req,
          metadata: { userId, attempts },
        });

        res.status(401).json({ error: 'Invalid User ID or password' });
        return;
      }

      req.session.user = {
        id: user.id,
        userId: user.userId,
        fullName: user.fullName,
        role: user.role,
      };

      await new Promise<void>((resolve, reject) => {
        req.session.save((err) => (err ? reject(err) : resolve()));
      });

      void prisma.user
        .update({
          where: { id: user.id },
          data: {
            failedLoginAttempts: 0,
            lockedUntil: null,
            lastLoginAt: new Date(),
          },
        })
        .catch(() => undefined);

      void recordAuditLog({
        actorUserId: user.id,
        actorRole: user.role,
        action: 'LOGIN_SUCCESS',
        resourceType: 'auth',
        req,
      }).catch(() => undefined);

      res.json({
        user: {
          id: user.id,
          userId: user.userId,
          fullName: user.fullName,
          role: user.role,
          mustChangePassword: user.mustChangePassword,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/logout', requireAuth, doubleCsrfProtection, async (req: Request, res: Response) => {
  const user = req.session.user;
  await recordAuditLog({
    actorUserId: user?.id,
    actorRole: user?.role,
    action: 'LOGOUT',
    resourceType: 'auth',
    req,
  });

  req.session.destroy(() => {
    res.clearCookie('mediflow.sid');
    res.json({ message: 'Logged out successfully' });
  });
});

router.get('/me', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const dbUser = await prisma.user.findUnique({
      where: { id: req.session.user!.id },
      select: {
        id: true,
        userId: true,
        fullName: true,
        email: true,
        role: true,
        isActive: true,
        mustChangePassword: true,
        lastLoginAt: true,
      },
    });
    res.json({ user: dbUser });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/change-password',
  requireAuth,
  doubleCsrfProtection,
  validateBody(changePasswordSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { currentPassword, newPassword } = req.body as z.infer<typeof changePasswordSchema>;
      const user = await prisma.user.findUnique({ where: { id: req.session.user!.id } });
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      const valid = await argon2.verify(user.passwordHash, currentPassword);
      if (!valid) {
        res.status(400).json({ error: 'Current password is incorrect' });
        return;
      }

      const passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash, mustChangePassword: false },
      });

      await recordAuditLog({
        actorUserId: user.id,
        actorRole: user.role,
        action: 'PASSWORD_CHANGED',
        resourceType: 'user',
        resourceId: user.id,
        req,
      });

      res.json({ message: 'Password updated successfully' });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
