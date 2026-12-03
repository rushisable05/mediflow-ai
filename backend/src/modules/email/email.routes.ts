import crypto from 'crypto';
import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import {
  ConversationStatus,
  EmailCategory,
  EmailDirection,
  StaffRole,
} from '@prisma/client';
import { z } from 'zod';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { isRedisAvailable } from '../../config/redis';
import { requireAuth, requireRole } from '../../middleware/auth';
import { doubleCsrfProtection } from '../../middleware/csrf';
import { validateBody } from '../../middleware/validate';
import { recordAuditLog } from '../../utils/audit';
import { sendClinicEmail } from './email.service';
import { syncGmailInbox } from './imap-sync.service';

const router = Router();

const ALLOWED_MIME = new Set(['application/pdf', 'image/jpeg', 'image/png', 'text/plain']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Blocked unsafe attachment type: ${file.mimetype}`));
    }
  },
});

function sanitizeHtml(html?: string): string | null {
  if (!html) return null;
  return html.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '').replace(/on\w+="[^"]*"/gi, '');
}

// SendGrid Inbound Parse Webhook
router.post(
  '/webhooks/inbound',
  upload.any(),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const configuredToken = env.SENDGRID_INBOUND_WEBHOOK_TOKEN;
      if (configuredToken) {
        const providedToken =
          String(req.headers['x-webhook-token'] || '') || String(req.query.token || '');
        if (providedToken !== configuredToken) {
          res.status(401).json({ error: 'Invalid webhook verification token' });
          return;
        }
      }

      const fromEmail = String(req.body.from || '').trim().toLowerCase();
      const toEmail = String(req.body.to || env.SENDGRID_FROM_EMAIL).trim().toLowerCase();
      const subject = String(req.body.subject || '(No Subject)').trim();
      const bodyText = String(req.body.text || req.body.html || '').trim();
      const externalMessageId =
        String(req.body['Message-ID'] || req.body.messageId || '').trim() ||
        crypto.createHash('sha256').update(`${fromEmail}:${subject}:${bodyText}`).digest('hex');

      if (!fromEmail || !bodyText) {
        res.status(400).json({ error: 'Missing required email fields (from, text)' });
        return;
      }

      // Prevent duplicate webhook processing
      const existingMsg = await prisma.emailMessage.findUnique({
        where: { externalMessageId },
      });
      if (existingMsg) {
        res.status(200).json({ status: 'duplicate_ignored', messageId: existingMsg.id });
        return;
      }

      const matchedPatient = await prisma.patient.findFirst({
        where: { email: fromEmail },
      });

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

      const files = (req.files as Express.Multer.File[]) || [];
      const attachmentsMeta = files.map((f) => ({
        filename: f.originalname.replace(/[^a-zA-Z0-9._-]/g, '_'),
        mimetype: f.mimetype,
        size: f.size,
      }));

      const savedMessage = await prisma.emailMessage.create({
        data: {
          conversationId: conversation.id,
          externalMessageId,
          direction: EmailDirection.INBOUND,
          fromEmail,
          toEmail,
          subject,
          bodyText,
          bodyHtmlSanitized: sanitizeHtml(req.body.html),
          attachmentsMeta,
          deliveryStatus: 'RECEIVED',
        },
      });

      res.status(202).json({ status: 'accepted', messageId: savedMessage.id });
    } catch (err) {
      next(err);
    }
  }
);

// Doctor-only: view patient email conversations
router.get(
  '/conversations',
  requireAuth,
  requireRole(StaffRole.DOCTOR),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const conversations = await prisma.emailConversation.findMany({
        orderBy: { lastMessageAt: 'desc' },
        include: {
          messages: {
            orderBy: { createdAt: 'asc' },
          },
        },
      });
      res.json({ conversations });
    } catch (err) {
      next(err);
    }
  }
);

const doctorReplySchema = z.object({
  replyBody: z.string().trim().min(2).max(5000),
});

router.post(
  '/conversations/:id/reply',
  requireAuth,
  requireRole(StaffRole.DOCTOR),
  doubleCsrfProtection,
  validateBody(doctorReplySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const { replyBody } = req.body as z.infer<typeof doctorReplySchema>;

      const conv = await prisma.emailConversation.findUnique({ where: { id } });
      if (!conv) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
      }

      const sendRes = await sendClinicEmail({
        to: conv.senderEmail,
        subject: `Re: ${conv.subject}`,
        text: replyBody,
        patientId: conv.patientId ?? undefined,
        eventType: 'DOCTOR_DIRECT_REPLY',
      });

      const savedMsg = await prisma.emailMessage.create({
        data: {
          conversationId: conv.id,
          direction: EmailDirection.OUTBOUND,
          fromEmail: env.SENDGRID_FROM_EMAIL,
          toEmail: conv.senderEmail,
          subject: `Re: ${conv.subject}`,
          bodyText: replyBody,
          deliveryStatus: sendRes.sent ? 'SENT' : 'FAILED',
        },
      });

      await prisma.emailConversation.update({
        where: { id: conv.id },
        data: { status: ConversationStatus.RESOLVED, lastMessageAt: new Date() },
      });

      await recordAuditLog({
        actorUserId: req.session.user!.id,
        actorRole: StaffRole.DOCTOR,
        action: 'DOCTOR_EMAIL_REPLY_SENT',
        resourceType: 'email_conversation',
        resourceId: conv.id,
        req,
      });

      res.status(201).json({ message: savedMsg, sent: sendRes.sent, error: sendRes.error });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/conversations/:id',
  requireAuth,
  requireRole(StaffRole.DOCTOR),
  doubleCsrfProtection,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const conv = await prisma.emailConversation.findUnique({ where: { id } });
      if (!conv) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
      }

      await prisma.emailConversation.delete({ where: { id } });

      await recordAuditLog({
        actorUserId: req.session.user!.id,
        actorRole: StaffRole.DOCTOR,
        action: 'EMAIL_CONVERSATION_DELETED',
        resourceType: 'email_conversation',
        resourceId: id,
        req,
      });

      res.json({ message: 'Email conversation deleted' });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/sync-inbox',
  requireAuth,
  requireRole(StaffRole.DOCTOR),
  doubleCsrfProtection,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await syncGmailInbox();
      if (!result.configured) {
        res.status(400).json({
          error: 'Gmail IMAP is not configured. Add GMAIL_IMAP_APP_PASSWORD in backend/.env.',
        });
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
