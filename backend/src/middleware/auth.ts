import { Request, Response, NextFunction } from 'express';
import { StaffRole } from '@prisma/client';
import { prisma } from '../config/prisma';

export interface SessionUser {
  id: string;
  userId: string;
  fullName: string;
  role: StaffRole;
}

declare module 'express-session' {
  interface SessionData {
    user?: SessionUser;
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const sessionUser = req.session?.user;
  if (!sessionUser) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  try {
    const dbUser = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: { id: true, userId: true, fullName: true, role: true, isActive: true },
    });

    if (!dbUser || !dbUser.isActive) {
      req.session.destroy(() => undefined);
      res.status(401).json({ error: 'Account inactive or no longer exists' });
      return;
    }

    req.session.user = {
      id: dbUser.id,
      userId: dbUser.userId,
      fullName: dbUser.fullName,
      role: dbUser.role,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles: StaffRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = req.session?.user;
    if (!user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!allowedRoles.includes(user.role)) {
      res.status(403).json({ error: 'Forbidden: insufficient permissions' });
      return;
    }
    next();
  };
}
