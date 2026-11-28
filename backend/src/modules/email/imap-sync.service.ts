import crypto from 'crypto';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { ConversationStatus, EmailDirection } from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { triageInboundEmail } from './ai-triage.service';

let syncing = false;

const IGNORED_SENDER_PATTERNS = [
  'noreply',
  'no-reply',
  'donotreply',
  'newsletter',
  'marketing',
  'promo',
  'mailer-daemon',
  'notifications@',
  'updates@',
  'alert@',
  'github.com',
  'linkedin.com',
  'facebookmail.com',
  'google.com',
  'amazon.',
  'flipkart.',
  'swiggy.',
  'zomato.',
];

const CLINIC_KEYWORDS = [
  'clinic',
  'doctor',
  'dr.',
  'appointment',
  'booking',
  'slot',
  'reschedule',
  'cancel',
  'consult',
  'consultation',
  'checkup',
  'visit',
  'queue',
  'token',
  'mediflow',
  'timings',
  'fee',
  'fever',
  'pain',
  'cough',
  'cold',
  'headache',
  'medicine',
  'tablet',
  'prescription',
  'dosage',
  'symptom',
  'sick',
  'unwell',
  'not good',
  'not well',
  'health',
  'blood',
  'report',
  'rash',
  'allergy',
  'emergency',
  'breathing',
  'chest',
  'dizzy',
  'vomit',
  'stomach',
  'infection',
  'patient',
];

export function isClinicRelatedEmail(params: {
  fromEmail: string;
  subject: string;
  bodyText: string;
  hasBulkHeader?: boolean;
}): boolean {
  const fromLower = params.fromEmail.toLowerCase();
  if (params.hasBulkHeader) return false;
  if (IGNORED_SENDER_PATTERNS.some((p) => fromLower.includes(p))) return false;

  const combined = `${params.subject} ${params.bodyText}`.toLowerCase();
  return CLINIC_KEYWORDS.some((kw) => combined.includes(kw));
}

export async function syncGmailInbox(): Promise<{
  imported: number;
  skipped: number;
  configured: boolean;
}> {
  if (!env.GMAIL_IMAP_USER || !env.GMAIL_IMAP_APP_PASSWORD) {
    return { imported: 0, skipped: 0, configured: false };
  }
  if (syncing) {
    return { imported: 0, skipped: 0, configured: true };
  }

  syncing = true;
  let imported = 0;
  let skipped = 0;

  const client = new ImapFlow({
    host: 'imap.gmail.com',
    port: 993,
    secure: true,
    auth: {
      user: env.GMAIL_IMAP_USER,
      pass: env.GMAIL_IMAP_APP_PASSWORD,
    },
    logger: false,
  });

  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');

    try {
      const uids = await client.search({ seen: false }, { uid: true });
      const recentUids = Array.isArray(uids) ? uids.slice(-15) : [];

      for (const uid of recentUids) {
        const msg = await client.fetchOne(uid, { source: true }, { uid: true });
        if (!msg || !msg.source) continue;

        const parsed = await simpleParser(msg.source);
        const fromEmail = parsed.from?.value?.[0]?.address?.trim().toLowerCase() || '';
        const subject = (parsed.subject || '(No Subject)').trim();
        const bodyText = (parsed.text || '').trim();
        const hasBulkHeader =
          parsed.headers.has('list-unsubscribe') ||
          String(parsed.headers.get('precedence') || '').toLowerCase() === 'bulk';

        if (!fromEmail || !bodyText || fromEmail === env.GMAIL_IMAP_USER.toLowerCase()) {
          skipped++;
          continue;
        }

        // Only import clinic/appointment/health-related emails
        if (!isClinicRelatedEmail({ fromEmail, subject, bodyText, hasBulkHeader })) {
          skipped++;
          continue;
        }

        const externalMessageId =
          parsed.messageId?.trim() ||
          crypto.createHash('sha256').update(`${fromEmail}:${subject}:${bodyText}`).digest('hex');

        const existing = await prisma.emailMessage.findUnique({
          where: { externalMessageId },
        });
        if (existing) {
          skipped++;
          continue;
        }

        const matchedPatient = await prisma.patient.findFirst({ where: { email: fromEmail } });
        const threadKey = crypto
          .createHash('sha256')
          .update(`${fromEmail}:${subject.replace(/^re:\s*/i, '').toLowerCase()}`)
          .digest('hex')
          .slice(0, 24);

        const conversation = await prisma.emailConversation.upsert({
          where: { threadKey },
          update: { lastMessageAt: new Date() },
          create: {
            threadKey,
            patientId: matchedPatient?.id ?? null,
            senderEmail: fromEmail,
            subject,
            status: ConversationStatus.OPEN,
          },
        });

        const savedMessage = await prisma.emailMessage.create({
          data: {
            conversationId: conversation.id,
            externalMessageId,
            direction: EmailDirection.INBOUND,
            fromEmail,
            toEmail: env.GMAIL_IMAP_USER.toLowerCase(),
            subject,
            bodyText,
            deliveryStatus: 'RECEIVED',
          },
        });

        await triageInboundEmail(savedMessage.id);
        await client.messageFlagsAdd(uid, ['\\Seen'], { uid: true });
        imported++;
      }
    } finally {
      lock.release();
    }

    await client.logout();
  } catch (err) {
    console.error('[Gmail IMAP Sync Error]', (err as Error).message);
  } finally {
    syncing = false;
  }

  return { imported, skipped, configured: true };
}

export function startGmailImapPoller(): void {
  if (!env.GMAIL_IMAP_USER || !env.GMAIL_IMAP_APP_PASSWORD) {
    return;
  }
  console.log(`[Gmail IMAP] Clinic-only auto-sync enabled for ${env.GMAIL_IMAP_USER} (every 30s).`);
  setInterval(() => {
    syncGmailInbox().catch(() => undefined);
  }, 30_000);
}
