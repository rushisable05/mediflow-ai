import { Router, Request, Response, NextFunction } from 'express';
import { StaffRole } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth, requireRole } from '../../middleware/auth';
import { doubleCsrfProtection } from '../../middleware/csrf';
import { validateBody } from '../../middleware/validate';
import { recordAuditLog } from '../../utils/audit';

const router = Router();

let publicInfoCache: { data: unknown; expiresAt: number } | null = null;
export function invalidatePublicInfoCache(): void {
  publicInfoCache = null;
}

const settingsSchema = z.object({
  clinicName: z.string().min(2).max(120).optional(),
  address: z.string().min(5).max(300).optional(),
  phone: z.string().min(5).max(30).optional(),
  supportEmail: z.string().email().optional(),
  slotDurationMinutes: z.number().int().min(10).max(60).optional(),
  bufferMinutes: z.number().int().min(0).max(30).optional(),
  maxAdvanceBookingDays: z.number().int().min(1).max(90).optional(),
  aiAutoSendAdminReplies: z.boolean().optional(),
  videoEnabled: z.boolean().optional(),
  whatsappEnabled: z.boolean().optional(),
});

const availabilitySchema = z.object({
  schedule: z
    .array(
      z.object({
        dayOfWeek: z.number().int().min(0).max(6),
        isWorkingDay: z.boolean(),
        startTime: z.string().regex(/^\d{2}:\d{2}$/),
        endTime: z.string().regex(/^\d{2}:\d{2}$/),
        breakStartTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
        breakEndTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
      })
    )
    .min(1)
    .max(7),
});

const leaveSchema = z.object({
  leaveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  isFullDay: z.boolean().default(true),
  startTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
  endTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
  reason: z.string().trim().min(2).max(200),
});

// Public endpoint: clinic info & doctor profile (no login)
router.get('/public-info', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    if (publicInfoCache && Date.now() < publicInfoCache.expiresAt) {
      res.json(publicInfoCache.data);
      return;
    }

    const [settings, doctorProfiles] = await Promise.all([
      prisma.clinicSettings.findFirst(),
      prisma.doctorProfile.findMany({
        where: { user: { isActive: true } },
        orderBy: { createdAt: 'asc' },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              doctorAvailability: { orderBy: { dayOfWeek: 'asc' } },
            },
          },
        },
      }),
    ]);

    const doctors = doctorProfiles.map((dp) => ({
      id: dp.user.id,
      fullName: dp.user.fullName,
      specialization: dp.specialization,
      qualifications: dp.qualifications,
      registrationNo: dp.registrationNo,
      bio: dp.bio,
      consultationFee: dp.consultationFee,
      availability: dp.user.doctorAvailability,
    }));

    const payload = {
      clinic: settings
        ? {
          clinicName: settings.clinicName,
          address: settings.address,
          phone: settings.phone,
          supportEmail: settings.supportEmail,
          slotDurationMinutes: settings.slotDurationMinutes,
          maxAdvanceBookingDays: settings.maxAdvanceBookingDays,
          videoEnabled: settings.videoEnabled,
        }
        : null,
      doctors,
      doctor: doctors[0] ?? null,
      availability: doctors[0]?.availability ?? [],
    };

    publicInfoCache = { data: payload, expiresAt: Date.now() + 30_000 };
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

router.get('/settings', requireAuth, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const settings = await prisma.clinicSettings.findFirst();
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/settings',
  requireAuth,
  requireRole(StaffRole.DOCTOR),
  doubleCsrfProtection,
  validateBody(settingsSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const existing = await prisma.clinicSettings.findFirst();
      if (!existing) {
        res.status(404).json({ error: 'Clinic settings not initialized' });
        return;
      }

      const updated = await prisma.clinicSettings.update({
        where: { id: existing.id },
        data: req.body,
      });
      invalidatePublicInfoCache();

      await recordAuditLog({
        actorUserId: req.session.user!.id,
        actorRole: StaffRole.DOCTOR,
        action: 'CLINIC_SETTINGS_UPDATED',
        resourceType: 'clinic_settings',
        resourceId: updated.id,
        req,
      });

      res.json({ settings: updated });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/availability', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const queryDoctorId = req.query.doctorId ? String(req.query.doctorId) : undefined;
    const sessionDoctorId =
      req.session?.user?.role === StaffRole.DOCTOR ? req.session.user.id : undefined;
    let targetDoctorId = queryDoctorId || sessionDoctorId;

    if (!targetDoctorId) {
      const firstDoc = await prisma.user.findFirst({
        where: { role: StaffRole.DOCTOR, isActive: true },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
      targetDoctorId = firstDoc?.id;
    }

    const availability = await prisma.doctorAvailability.findMany({
      where: targetDoctorId ? { doctorUserId: targetDoctorId } : undefined,
      orderBy: { dayOfWeek: 'asc' },
    });
    res.json({ availability });
  } catch (err) {
    next(err);
  }
});

router.put(
  '/availability',
  requireAuth,
  requireRole(StaffRole.DOCTOR),
  doubleCsrfProtection,
  validateBody(availabilitySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const doctorUserId = req.session.user!.id;
      const { schedule } = req.body as z.infer<typeof availabilitySchema>;
      for (const day of schedule) {
        await prisma.doctorAvailability.upsert({
          where: {
            doctorUserId_dayOfWeek: {
              doctorUserId,
              dayOfWeek: day.dayOfWeek,
            },
          },
          update: {
            isWorkingDay: day.isWorkingDay,
            startTime: day.startTime,
            endTime: day.endTime,
            breakStartTime: day.breakStartTime ?? null,
            breakEndTime: day.breakEndTime ?? null,
          },
          create: {
            doctorUserId,
            dayOfWeek: day.dayOfWeek,
            isWorkingDay: day.isWorkingDay,
            startTime: day.startTime,
            endTime: day.endTime,
            breakStartTime: day.breakStartTime ?? null,
            breakEndTime: day.breakEndTime ?? null,
          },
        });
      }

      await recordAuditLog({
        actorUserId: doctorUserId,
        actorRole: StaffRole.DOCTOR,
        action: 'DOCTOR_AVAILABILITY_UPDATED',
        resourceType: 'doctor_availability',
        req,
      });

      const availability = await prisma.doctorAvailability.findMany({
        where: { doctorUserId },
        orderBy: { dayOfWeek: 'asc' },
      });
      invalidatePublicInfoCache();
      res.json({ availability });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/leaves', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const isDoctor = req.session.user?.role === StaffRole.DOCTOR;
    const leaves = await prisma.doctorLeave.findMany({
      where: isDoctor
        ? { OR: [{ doctorUserId: req.session.user!.id }, { doctorUserId: null }] }
        : undefined,
      orderBy: { leaveDate: 'asc' },
    });
    res.json({ leaves });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/leaves',
  requireAuth,
  requireRole(StaffRole.DOCTOR),
  doubleCsrfProtection,
  validateBody(leaveSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body as z.infer<typeof leaveSchema>;
      const leave = await prisma.doctorLeave.create({
        data: {
          doctorUserId: req.session.user!.id,
          leaveDate: new Date(`${data.leaveDate}T00:00:00.000Z`),
          isFullDay: data.isFullDay,
          startTime: data.isFullDay ? null : data.startTime ?? null,
          endTime: data.isFullDay ? null : data.endTime ?? null,
          reason: data.reason,
          createdById: req.session.user!.id,
        },
      });

      await recordAuditLog({
        actorUserId: req.session.user!.id,
        actorRole: StaffRole.DOCTOR,
        action: 'DOCTOR_LEAVE_ADDED',
        resourceType: 'doctor_leave',
        resourceId: leave.id,
        req,
        metadata: { leaveDate: data.leaveDate },
      });

      res.status(201).json({ leave });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/leaves/:id',
  requireAuth,
  requireRole(StaffRole.DOCTOR),
  doubleCsrfProtection,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await prisma.doctorLeave.delete({ where: { id: String(req.params.id) } });
      res.json({ message: 'Leave removed' });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
