import { Worker } from 'bullmq';
import { env } from '../config/env';
import { getRedisClient } from '../config/redis';
import { sendClinicEmail } from '../modules/email/email.service';
import { triageInboundEmail } from '../modules/email/ai-triage.service';
import { AiTriageJobPayload, NotificationJobPayload } from './queues';

export function startWorkers(): void {
  const redis = getRedisClient();
  if (!redis) return;

  const notificationWorker = new Worker<NotificationJobPayload>(
    'mediflow-notifications',
    async (job) => {
      const data = job.data;

      if (data.email) {
        const subjectMap: Record<NotificationJobPayload['eventType'], string> = {
          BOOKING_CONFIRMATION: `Appointment Confirmed (${data.bookingReference})`,
          BOOKING_CANCELLED: `Appointment Cancelled (${data.bookingReference})`,
          BOOKING_RESCHEDULED: `Appointment Rescheduled (${data.bookingReference})`,
          APPOINTMENT_REMINDER: `Appointment Reminder (${data.bookingReference})`,
          QUEUE_TURN_ALERT: `Your Queue Turn (${data.tokenDisplay})`,
          AI_SUPPORT_REPLY: data.customSubject || 'MediFlow Clinic Support',
        };

        const videoLink =
          data.videoJoinToken && data.bookingReference
            ? `\n\nDirect Video Room (Mobile & Desktop HTTPS):\nhttps://${env.JITSI_DOMAIN}/${
                data.videoRoomName || ''
              }#config.disableRecord=true\n\nClinic Portal Video Link:\n${
                env.FRONTEND_URL
              }/video-join?ref=${encodeURIComponent(
                data.bookingReference
              )}&token=${encodeURIComponent(data.videoJoinToken)}`
            : '';

        const body =
          data.customBody ||
          `Hello ${data.fullName},\n\nUpdate for booking ${data.bookingReference ?? data.tokenDisplay ?? ''}: ${data.eventType.replace(/_/g, ' ')} on ${data.appointmentDate ?? ''} at ${data.startTime ?? ''}.${videoLink}\n\nThank you,\nMediFlow Care Clinic`;

        await sendClinicEmail({
          to: data.email,
          subject: subjectMap[data.eventType],
          text: body,
          patientId: data.patientId,
          appointmentId: data.appointmentId,
          eventType: data.eventType,
        });
      }
    },
    { connection: redis }
  );

  const aiWorker = new Worker<AiTriageJobPayload>(
    'mediflow-ai-triage',
    async (job) => {
      await triageInboundEmail(job.data.emailMessageId);
    },
    { connection: redis }
  );

  notificationWorker.on('failed', (job, err) => {
    console.error(`[NotificationWorker] Job ${job?.id} failed:`, err.message);
  });

  aiWorker.on('failed', (job, err) => {
    console.error(`[AiTriageWorker] Job ${job?.id} failed:`, err.message);
  });

  console.log('[BullMQ] Background workers initialized.');
}
