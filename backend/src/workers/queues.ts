import { Queue } from 'bullmq';
import { env } from '../config/env';
import { getRedisClient } from '../config/redis';
import { sendClinicEmail } from '../modules/email/email.service';

export interface NotificationJobPayload {
  patientId: string;
  appointmentId?: string;
  eventType:
    | 'BOOKING_CONFIRMATION'
    | 'BOOKING_CANCELLED'
    | 'BOOKING_RESCHEDULED'
    | 'APPOINTMENT_REMINDER'
    | 'APPOINTMENT_COMPLETED_THANK_YOU'
    | 'QUEUE_TURN_ALERT'
    | 'AI_SUPPORT_REPLY';
  email?: string;
  phone?: string;
  fullName: string;
  bookingReference?: string;
  appointmentDate?: string;
  startTime?: string;
  videoJoinToken?: string;
  videoRoomName?: string;
  tokenDisplay?: string;
  customSubject?: string;
  customBody?: string;
}

export interface AiTriageJobPayload {
  emailMessageId: string;
}

let notificationQueue: Queue<NotificationJobPayload> | null = null;
let aiTriageQueue: Queue<AiTriageJobPayload> | null = null;

export function getNotificationQueue(): Queue<NotificationJobPayload> | null {
  const redis = getRedisClient();
  if (!redis) return null;
  if (!notificationQueue) {
    notificationQueue = new Queue<NotificationJobPayload>('mediflow-notifications', {
      connection: redis,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    });
  }
  return notificationQueue;
}

export function getAiTriageQueue(): Queue<AiTriageJobPayload> | null {
  const redis = getRedisClient();
  if (!redis) return null;
  if (!aiTriageQueue) {
    aiTriageQueue = new Queue<AiTriageJobPayload>('mediflow-ai-triage', {
      connection: redis,
      defaultJobOptions: {
        attempts: 2,
        backoff: { type: 'exponential', delay: 1500 },
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    });
  }
  return aiTriageQueue;
}

export async function enqueueNotification(
  payload: NotificationJobPayload,
  delayMs?: number
): Promise<void> {
  try {
    const queue = getNotificationQueue();
    if (queue) {
      await queue.add(
        payload.eventType,
        payload,
        delayMs && delayMs > 0 ? { delay: delayMs } : undefined
      );
      return;
    }

    if (delayMs && delayMs > 0) {
      console.log(
        `[FollowUp Reminder] Redis not configured; skipping delayed send (${Math.round(
          delayMs / 3600_000
        )}h) for ${payload.email ?? payload.patientId}.`
      );
      return;
    }

    // Direct SendGrid fallback when Redis/BullMQ is not configured (e.g. free Render tier)
    if (payload.email) {
      if (payload.eventType === 'APPOINTMENT_COMPLETED_THANK_YOU') {
        void sendClinicEmail({
          to: payload.email,
          subject: `Thank You for Visiting MediFlow Care Clinic (${payload.bookingReference ?? ''})`,
          text: `Dear ${payload.fullName},\n\nThank you for visiting MediFlow Care Clinic on ${
            payload.appointmentDate ?? ''
          } (Ref: ${
            payload.bookingReference ?? ''
          }).\n\nWe truly appreciate your trust in our care. Wishing you a speedy recovery and great health ahead!\n\nIf you have any follow-up questions, simply reply to this email or book a follow-up anytime.\n\nWarm regards,\nDr. Aarav Sharma & Team\nMediFlow Care Clinic`,
          html: `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;background:#ffffff;">
            <h2 style="color:#0f766e;margin-top:0;">Thank You for Visiting MediFlow Care Clinic</h2>
            <p style="color:#334155;font-size:15px;line-height:1.6;">Dear <strong>${payload.fullName}</strong>,</p>
            <p style="color:#334155;font-size:15px;line-height:1.6;">Thank you for your consultation on <strong>${payload.appointmentDate ?? ''}</strong> (Booking Ref: <code>${payload.bookingReference ?? ''}</code>).</p>
            <p style="color:#334155;font-size:15px;line-height:1.6;">We hope your visit was comfortable and helpful. Wishing you a speedy recovery and continued good health!</p>
            <p style="color:#475569;font-size:14px;line-height:1.6;">If you need any follow-up assistance, feel free to reply to this email anytime.</p>
            <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;" />
            <p style="color:#64748b;font-size:13px;margin:0;">Warm regards,<br/><strong>Dr. Aarav Sharma &amp; Team</strong><br/>MediFlow Care Clinic</p>
          </div>`,
          patientId: payload.patientId,
          appointmentId: payload.appointmentId,
          eventType: payload.eventType,
        }).catch((e) => console.error('[Fallback Email Error]', (e as Error).message));
        return;
      }

      const videoLink =
        payload.videoJoinToken && payload.bookingReference
          ? `\n\nDirect Video Room (Mobile & Desktop HTTPS):\nhttps://${env.JITSI_DOMAIN}/${
              payload.videoRoomName || ''
            }#config.disableRecord=true`
          : '';
      void sendClinicEmail({
        to: payload.email,
        subject: `Appointment Update (${payload.bookingReference ?? payload.tokenDisplay ?? ''})`,
        text:
          payload.customBody ||
          `Hello ${payload.fullName},\n\nUpdate for booking ${
            payload.bookingReference ?? payload.tokenDisplay ?? ''
          }: ${payload.eventType.replace(/_/g, ' ')} on ${payload.appointmentDate ?? ''} at ${
            payload.startTime ?? ''
          }.${videoLink}\n\nThank you,\nMediFlow Care Clinic`,
        patientId: payload.patientId,
        appointmentId: payload.appointmentId,
        eventType: payload.eventType,
      }).catch((e) => console.error('[Fallback Email Error]', (e as Error).message));
    }
  } catch (err) {
    console.warn('[Queue] Failed to process notification:', (err as Error).message);
  }
}

export async function enqueueAiTriage(payload: AiTriageJobPayload): Promise<void> {
  try {
    const queue = getAiTriageQueue();
    if (queue) {
      await queue.add('TRIAGE_EMAIL', payload);
    }
  } catch (err) {
    console.warn('[Queue] Failed to enqueue AI triage:', (err as Error).message);
  }
}
