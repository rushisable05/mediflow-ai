import { Worker } from 'bullmq';
import { env } from '../config/env';
import { getRedisClient } from '../config/redis';
import { sendClinicEmail, EmailAttachment } from '../modules/email/email.service';
import { buildPrescriptionPdfForAppointment } from '../modules/consultations/prescription-pdf.service';
import { NotificationJobPayload } from './queues';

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
          APPOINTMENT_COMPLETED_THANK_YOU: `Thank You for Visiting MediFlow Care Clinic (${data.bookingReference})`,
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

        let attachments: EmailAttachment[] | undefined;
        let prescriptionNote = '';
        if (data.eventType === 'APPOINTMENT_COMPLETED_THANK_YOU' && data.appointmentId) {
          const pdf = await buildPrescriptionPdfForAppointment(data.appointmentId);
          if (pdf) {
            attachments = [
              {
                content: pdf.buffer.toString('base64'),
                filename: `prescription-${pdf.bookingReference}.pdf`,
                type: 'application/pdf',
                disposition: 'attachment',
              },
            ];
            prescriptionNote = '\n\nPlease find your digital e-Prescription attached to this email as a PDF.';
          }
        }

        const body =
          data.customBody ||
          (data.eventType === 'APPOINTMENT_COMPLETED_THANK_YOU'
            ? `Dear ${data.fullName},\n\nThank you for visiting MediFlow Care Clinic on ${
                data.appointmentDate ?? ''
              } (Booking Ref: ${
                data.bookingReference ?? ''
              }).${prescriptionNote}\n\nWishing you a speedy recovery and great health ahead!\n\nWarm regards,\nDr. Aarav Sharma & Team\nMediFlow Care Clinic`
            : `Hello ${data.fullName},\n\nUpdate for booking ${
                data.bookingReference ?? data.tokenDisplay ?? ''
              }: ${data.eventType.replace(/_/g, ' ')} on ${data.appointmentDate ?? ''} at ${
                data.startTime ?? ''
              }.${videoLink}\n\nThank you,\nMediFlow Care Clinic`);

        await sendClinicEmail({
          to: data.email,
          subject: subjectMap[data.eventType],
          text: body,
          attachments,
          patientId: data.patientId,
          appointmentId: data.appointmentId,
          eventType: data.eventType,
        });
      }
    },
    { connection: redis }
  );

  notificationWorker.on('failed', (job, err) => {
    console.error(`[NotificationWorker] Job ${job?.id} failed:`, err.message);
  });

  console.log('[BullMQ] Background workers initialized.');
}
