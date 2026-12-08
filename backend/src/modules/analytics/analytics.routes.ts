import { Router, Request, Response, NextFunction } from 'express';
import OpenAI from 'openai';
import {
  AiFeature,
  AppointmentStatus,
  AppointmentType,
  NotificationStatus,
  StaffRole,
} from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { requireAuth, requireRole } from '../../middleware/auth';

const router = Router();
const openai = env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: env.OPENAI_API_KEY, maxRetries: 0, timeout: 4000 })
  : null;
let aiQuotaCooldownUntil = 0;
let metricsCache: { data: Awaited<ReturnType<typeof computeClinicMetrics>>; expiresAt: number } | null = null;
let aiSummaryCache: { summary: string; expiresAt: number } | null = null;

router.use(requireAuth, requireRole(StaffRole.DOCTOR));

async function computeClinicMetrics() {
  const now = new Date();
  const todayStart = new Date(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`);
  const weekAgo = new Date(todayStart.getTime() - 6 * 24 * 60 * 60 * 1000);
  const monthAgo = new Date(todayStart.getTime() - 30 * 24 * 60 * 60 * 1000);

  const [
    dailyAppointments,
    weeklyAppointments,
    monthlyAppointments,
    totalPatients,
    completedAppointments,
    cancelledAppointments,
    confirmedAppointments,
    checkedInAppointments,
    videoAppointments,
    inPersonAppointments,
    recentWeekAppointments,
    queueEntries,
    notificationsTotal,
    notificationsDelivered,
    emailConversationsTotal,
    emailConversationsResolved,
  ] = await Promise.all([
    prisma.appointment.count({ where: { appointmentDate: todayStart } }),
    prisma.appointment.count({ where: { appointmentDate: { gte: weekAgo } } }),
    prisma.appointment.count({ where: { appointmentDate: { gte: monthAgo } } }),
    prisma.patient.count(),
    prisma.appointment.count({ where: { status: AppointmentStatus.COMPLETED } }),
    prisma.appointment.count({ where: { status: AppointmentStatus.CANCELLED } }),
    prisma.appointment.count({ where: { status: AppointmentStatus.CONFIRMED } }),
    prisma.appointment.count({ where: { status: AppointmentStatus.CHECKED_IN } }),
    prisma.appointment.count({ where: { type: AppointmentType.VIDEO } }),
    prisma.appointment.count({ where: { type: AppointmentType.IN_PERSON } }),
    prisma.appointment.findMany({
      where: { appointmentDate: { gte: weekAgo, lte: todayStart } },
      select: { appointmentDate: true },
    }),
    prisma.queueEntry.findMany({
      where: { queueDate: todayStart },
      select: { estimatedWaitMinutes: true },
    }),
    prisma.notification.count(),
    prisma.notification.count({
      where: { status: { in: [NotificationStatus.SENT, NotificationStatus.DELIVERED, NotificationStatus.READ] } },
    }),
    prisma.emailConversation.count(),
    prisma.emailConversation.count({ where: { status: 'RESOLVED' } }),
  ]);

  const dailyTrend: Array<{ date: string; label: string; count: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(todayStart.getTime() - i * 24 * 60 * 60 * 1000);
    const iso = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' });
    const count = recentWeekAppointments.filter(
      (a) => a.appointmentDate.toISOString().slice(0, 10) === iso
    ).length;
    dailyTrend.push({ date: iso, label, count });
  }

  const avgQueueWaitMinutes =
    queueEntries.length > 0
      ? Math.round(
          queueEntries.reduce((acc, q) => acc + q.estimatedWaitMinutes, 0) / queueEntries.length
        )
      : 0;

  return {
    dailyAppointments,
    weeklyAppointments,
    monthlyAppointments,
    totalPatients,
    completedAppointments,
    cancelledAppointments,
    confirmedAppointments,
    checkedInAppointments,
    videoAppointments,
    inPersonAppointments,
    avgQueueWaitMinutes,
    notificationDeliveryRate:
      notificationsTotal > 0 ? Math.round((notificationsDelivered / notificationsTotal) * 100) : 100,
    emailResolutionRate:
      emailConversationsTotal > 0
        ? Math.round((emailConversationsResolved / emailConversationsTotal) * 100)
        : 100,
    dailyTrend,
  };
}

async function getVerifiedClinicMetrics() {
  if (metricsCache && Date.now() < metricsCache.expiresAt) {
    return metricsCache.data;
  }
  const data = await computeClinicMetrics();
  metricsCache = { data, expiresAt: Date.now() + 20_000 };
  return data;
}

router.get('/summary', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const metrics = await getVerifiedClinicMetrics();
    res.json({ metrics });
  } catch (err) {
    next(err);
  }
});

router.get('/ai-summary', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const metrics = await getVerifiedClinicMetrics();
    const startedAt = Date.now();

    const fallbackSummary = `Clinic Overview: ${metrics.dailyAppointments} appointments today, ${metrics.weeklyAppointments} this week, and ${metrics.monthlyAppointments} this month across ${metrics.totalPatients} registered patients. Completion count is ${metrics.completedAppointments} with ${metrics.cancelledAppointments} cancellations, average queue wait of ${metrics.avgQueueWaitMinutes} mins, and ${metrics.notificationDeliveryRate}% notification delivery rate.`;

    if (!openai || Date.now() < aiQuotaCooldownUntil) {
      res.json({ metrics, summary: fallbackSummary });
      return;
    }

    if (aiSummaryCache && Date.now() < aiSummaryCache.expiresAt) {
      res.json({ metrics, summary: aiSummaryCache.summary });
      return;
    }

    try {
      const completion = await openai.chat.completions.create({
        model: env.OPENAI_MODEL,
        messages: [
          {
            role: 'system',
            content:
              'Summarize these verified clinic statistics concisely in 2-3 sentences for the Doctor. Never invent numbers.',
          },
          { role: 'user', content: JSON.stringify(metrics) },
        ],
      });

      await prisma.aiUsageLog.create({
        data: {
          feature: AiFeature.ANALYTICS_SUMMARY,
          model: env.OPENAI_MODEL,
          promptTokens: completion.usage?.prompt_tokens ?? 0,
          completionTokens: completion.usage?.completion_tokens ?? 0,
          latencyMs: Date.now() - startedAt,
          status: 'SUCCESS',
        },
      });

      const summaryText = completion.choices[0].message.content || fallbackSummary;
      aiSummaryCache = { summary: summaryText, expiresAt: Date.now() + 5 * 60 * 1000 };

      res.json({
        metrics,
        summary: summaryText,
      });
    } catch (aiErr) {
      const msg = (aiErr as Error).message || '';
      if (
        msg.includes('429') ||
        msg.includes('401') ||
        msg.toLowerCase().includes('quota') ||
        msg.toLowerCase().includes('credit') ||
        msg.toLowerCase().includes('expired')
      ) {
        // Skip OpenAI retries for 10 minutes when billing credits are exhausted or key expired
        aiQuotaCooldownUntil = Date.now() + 10 * 60 * 1000;
      }
      console.warn('[AI Analytics Fallback]', msg);
      res.json({ metrics, summary: fallbackSummary });
    }
  } catch (err) {
    next(err);
  }
});

export default router;
