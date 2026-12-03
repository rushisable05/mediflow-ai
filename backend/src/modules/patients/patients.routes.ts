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
        const updated = await prisma.patient.update({
          where: { id: existing.id },
          data: {
            fullName: data.fullName,
            gender: data.gender ?? existing.gender,
            dateOfBirth: dob ?? existing.dateOfBirth,
            consentGiven: true,
            consentAt: new Date(),
          },
          select: { publicRef: true, fullName: true, email: true, phone: true, gender: true },
        });
        res.json({ patient: updated, alreadyRegistered: true });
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
