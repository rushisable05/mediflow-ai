import crypto from 'crypto';
import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import {
  AiApprovalStatus,
  ConversationStatus,
  EmailCategory,
  EmailDirection,
  StaffRole,
} from '@prisma/client';
import { z } from 'zod';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { requireAuth, requireRole } from '../../middleware/auth';
import { doubleCsrfProtection } from '../../middleware/csrf';
import { validateBody } from '../../middleware/validate';
import { recordAuditLog } from '../../utils/audit';
import { enqueueAiTriage } from '../../workers/queues';
import { sendClinicEmail } from './email.service';
import { triageInboundEmail } from './ai-triage.service';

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

      // Run AI triage immediately if Redis worker isn't active, or enqueue
      if (env.NODE_ENV === 'test') {
        await triageInboundEmail(savedMessage.id);
      } else {
        await enqueueAiTriage({ emailMessageId: savedMessage.id });
        // Also run inline if Redis is offline in local dev
        await triageInboundEmail(savedMessage.id);
      }

      res.status(202).json({ status: 'accepted', messageId: savedMessage.id });
    } catch (err) {
      next(err);
    }
  }
);

// Staff Email Support Endpoints
router.get(
  '/conversations',
  requireAuth,
  requireRole(StaffRole.DOCTOR, StaffRole.RECEPTIONIST),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const isReceptionist = req.session.user!.role === StaffRole.RECEPTIONIST;
      const conversations = await prisma.emailConversation.findMany({
        where: isReceptionist
          ? { category: { notIn: [EmailCategory.MEDICAL, EmailCategory.EMERGENCY] } }
          : undefined,
        orderBy: { lastMessageAt: 'desc' },
        include: {
          messages: {
            orderBy: { createdAt: 'asc' },
            include: { aiReplyLogs: true },
          },
        },
      });
      res.json({ conversations });
    } catch (err) {
      next(err);
    }
  }
);

const approveSchema = z.object({
  editedBody: z.string().trim().min(5).max(5000).optional(),
  action: z.enum(['APPROVE', 'REJECT']).default('APPROVE'),
});

router.post(
  '/ai-drafts/:id/review',
  requireAuth,
  requireRole(StaffRole.DOCTOR, StaffRole.RECEPTIONIST),
  doubleCsrfProtection,
  validateBody(approveSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id);
      const { editedBody, action } = req.body as z.infer<typeof approveSchema>;

      const draft = await prisma.aiReplyLog.findUnique({
        where: { id },
        include: { emailMessage: { include: { conversation: true } } },
      });

      if (!draft) {
        res.status(404).json({ error: 'AI draft not found' });
        return;
      }

      // Receptionist CANNOT approve medical or emergency AI responses
      if (
        req.session.user!.role === StaffRole.RECEPTIONIST &&
        (draft.category === EmailCategory.MEDICAL ||
          draft.category === EmailCategory.EMERGENCY ||
          draft.requiresDoctorApproval)
      ) {
        res.status(403).json({
          error: 'Forbidden: Only the Doctor can approve medical or escalated AI replies',
        });
        return;
      }

      if (action === 'REJECT') {
        const rejected = await prisma.aiReplyLog.update({
          where: { id },
          data: {
            approvalStatus: AiApprovalStatus.REJECTED,
            approvedByUserId: req.session.user!.id,
            approvedAt: new Date(),
          },
        });
        res.json({ draft: rejected });
        return;
      }

      const finalBody = editedBody || draft.draftBody;
      const status = editedBody ? AiApprovalStatus.EDITED_AND_SENT : AiApprovalStatus.APPROVED;

      await sendClinicEmail({
        to: draft.emailMessage.fromEmail,
        subject: `Re: ${draft.emailMessage.subject}`,
        text: finalBody,
        patientId: draft.emailMessage.conversation.patientId ?? undefined,
        eventType: 'AI_SUPPORT_REPLY',
      });

      await prisma.emailMessage.create({
        data: {
          conversationId: draft.emailMessage.conversationId,
          direction: EmailDirection.OUTBOUND,
          fromEmail: env.SENDGRID_FROM_EMAIL,
          toEmail: draft.emailMessage.fromEmail,
          subject: `Re: ${draft.emailMessage.subject}`,
          bodyText: finalBody,
          deliveryStatus: 'SENT',
        },
      });

      const updated = await prisma.aiReplyLog.update({
        where: { id },
        data: {
          approvalStatus: status,
          finalBody,
          approvedByUserId: req.session.user!.id,
          approvedAt: new Date(),
        },
      });

      await prisma.emailConversation.update({
        where: { id: draft.emailMessage.conversationId },
        data: { status: ConversationStatus.RESOLVED },
      });

      await recordAuditLog({
        actorUserId: req.session.user!.id,
        actorRole: req.session.user!.role,
        action: 'AI_EMAIL_DRAFT_APPROVED',
        resourceType: 'ai_reply_log',
        resourceId: id,
        req,
      });

      res.json({ draft: updated });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
