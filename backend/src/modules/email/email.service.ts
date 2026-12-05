import sgMail from '@sendgrid/mail';
import { NotificationChannel, NotificationStatus } from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';

if (env.SENDGRID_API_KEY) {
  sgMail.setApiKey(env.SENDGRID_API_KEY);
}

export interface EmailAttachment {
  content: string;
  filename: string;
  type: string;
  disposition?: 'attachment' | 'inline';
}

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: EmailAttachment[];
  patientId?: string;
  appointmentId?: string;
  eventType: string;
}

export async function sendClinicEmail(input: SendEmailInput): Promise<{ sent: boolean; error?: string }> {
  let status: NotificationStatus = NotificationStatus.SENT;
  let errorMessage: string | undefined;

  if (env.SENDGRID_API_KEY) {
    try {
      await sgMail.send({
        to: input.to,
        from: { email: env.SENDGRID_FROM_EMAIL, name: env.SENDGRID_FROM_NAME },
        subject: input.subject,
        text: input.text,
        html: input.html ?? input.text.replace(/\n/g, '<br/>'),
        attachments: input.attachments,
      });
    } catch (err) {
      status = NotificationStatus.FAILED;
      const sgErr = err as { response?: { body?: { errors?: Array<{ message?: string }> } }; message: string };
      errorMessage = sgErr.response?.body?.errors?.[0]?.message || sgErr.message;
      console.error('[SendGrid Error]', errorMessage);
    }
  } else {
    // Development / sandbox mode without live SendGrid key: log delivery cleanly
    const attachNames = input.attachments?.map((a) => a.filename).join(', ');
    console.log(
      `[SendGrid DryRun] To=${input.to} Subject="${input.subject}"${
        attachNames ? ` Attachments=[${attachNames}]` : ''
      }`
    );
  }

  if (input.patientId) {
    await prisma.notification.create({
      data: {
        patientId: input.patientId,
        appointmentId: input.appointmentId ?? null,
        channel: NotificationChannel.EMAIL,
        eventType: input.eventType,
        status,
        errorMessage: errorMessage ?? null,
        sentAt: status === NotificationStatus.SENT ? new Date() : null,
      },
    });
  }

  return { sent: status === NotificationStatus.SENT, error: errorMessage };
}
