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

export async function enqueueNotification(payload: NotificationJobPayload): Promise<void> {
  try {
    const queue = getNotificationQueue();
    if (queue) {
      await queue.add(payload.eventType, payload);
      return;
    }

    // Direct SendGrid fallback when Redis/BullMQ is not configured (e.g. free Render tier)
    if (payload.email) {
      const videoLink =
        payload.videoJoinToken && payload.bookingReference
          ? `\n\nDirect Video Room (Mobile & Desktop HTTPS):\nhttps://${env.JITSI_DOMAIN}/${
              payload.videoRoomName || ''
            }#config.disableRecord=true`
          : '';
      await sendClinicEmail({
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
      });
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
