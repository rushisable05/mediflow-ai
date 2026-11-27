import OpenAI from 'openai';
import {
  AiApprovalStatus,
  AiFeature,
  ConversationStatus,
  EmailCategory,
  EmailDirection,
  UrgencyLevel,
} from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { sendClinicEmail } from './email.service';

const openai = env.OPENAI_API_KEY ? new OpenAI({ apiKey: env.OPENAI_API_KEY }) : null;

const EMERGENCY_KEYWORDS = [
  'chest pain',
  'heart attack',
  'difficulty breathing',
  'shortness of breath',
  'unconscious',
  'severe bleeding',
  'stroke',
  'suicide',
  'overdose',
  'anaphylaxis',
];

const MEDICAL_KEYWORDS = [
  'prescription',
  'dosage',
  'medicine',
  'tablet',
  'symptom',
  'fever',
  'rash',
  'pain',
  'diagnosis',
  'lab report',
  'blood test',
  'side effect',
];

export function detectEmergency(text: string): boolean {
  const lower = text.toLowerCase();
  return EMERGENCY_KEYWORDS.some((kw) => lower.includes(kw));
}

export function classifyHeuristic(subject: string, body: string): {
  category: EmailCategory;
  urgency: UrgencyLevel;
  requiresDoctorApproval: boolean;
  draftBody: string;
} {
  const combined = `${subject} ${body}`.toLowerCase();

  if (detectEmergency(combined)) {
    return {
      category: EmailCategory.EMERGENCY,
      urgency: UrgencyLevel.EMERGENCY,
      requiresDoctorApproval: true,
      draftBody:
        'URGENT MEDICAL NOTICE: If you are experiencing a medical emergency (such as chest pain, severe bleeding, or difficulty breathing), please call emergency services (112 / 108) or visit the nearest hospital emergency department immediately. Our doctor has been alerted.',
    };
  }

  if (MEDICAL_KEYWORDS.some((kw) => combined.includes(kw))) {
    return {
      category: EmailCategory.MEDICAL,
      urgency: UrgencyLevel.MEDIUM,
      requiresDoctorApproval: true,
      draftBody:
        'Thank you for reaching out to MediFlow Care Clinic. Your clinical question has been forwarded to the Doctor for review. Please do not start or stop any medication until the Doctor responds.',
    };
  }

  if (
    combined.includes('book') ||
    combined.includes('appointment') ||
    combined.includes('reschedule') ||
    combined.includes('cancel')
  ) {
    return {
      category: EmailCategory.APPOINTMENT,
      urgency: UrgencyLevel.LOW,
      requiresDoctorApproval: false,
      draftBody:
        'Thank you for contacting MediFlow Care Clinic. You can book, reschedule, or cancel your appointment anytime without logging in through our public booking portal, or reply with your booking reference for assistance.',
    };
  }

  return {
    category: EmailCategory.ADMINISTRATIVE,
    urgency: UrgencyLevel.LOW,
    requiresDoctorApproval: false,
    draftBody:
      'Thank you for contacting MediFlow Care Clinic. Our reception team has received your inquiry and will assist you shortly. Clinic hours are Monday–Friday 09:00–17:00 and Saturday 09:00–14:00.',
  };
}

export async function triageInboundEmail(emailMessageId: string): Promise<void> {
  const emailMsg = await prisma.emailMessage.findUnique({
    where: { id: emailMessageId },
    include: { conversation: true },
  });
  if (!emailMsg) return;

  const startedAt = Date.now();
  let classification = classifyHeuristic(emailMsg.subject, emailMsg.bodyText);

  if (openai && !detectEmergency(`${emailMsg.subject} ${emailMsg.bodyText}`)) {
    try {
      const completion = await openai.chat.completions.create({
        model: env.OPENAI_MODEL,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: `Classify the clinic email and draft a safe reply.
Rules:
1. NEVER diagnose diseases, prescribe medication, or promise recovery.
2. Any clinical/symptom/medication question MUST have category="MEDICAL" and requiresDoctorApproval=true.
3. Emergency symptoms MUST have category="EMERGENCY", urgency="EMERGENCY", requiresDoctorApproval=true.
4. Return strict JSON: {"category":"APPOINTMENT|ADMINISTRATIVE|MEDICAL|EMERGENCY|FEEDBACK|OTHER","urgency":"LOW|MEDIUM|HIGH|EMERGENCY","requiresDoctorApproval":boolean,"draftBody":"string"}`,
          },
          {
            role: 'user',
            content: `Subject: ${emailMsg.subject}\nBody: ${emailMsg.bodyText}`,
          },
        ],
      });

      const raw = completion.choices[0].message.content || '{}';
      const parsed = JSON.parse(raw) as Partial<typeof classification>;
      if (parsed.category && parsed.draftBody) {
        classification = {
          category: parsed.category,
          urgency: parsed.urgency ?? UrgencyLevel.LOW,
          requiresDoctorApproval:
            parsed.category === EmailCategory.MEDICAL ||
            parsed.category === EmailCategory.EMERGENCY
              ? true
              : Boolean(parsed.requiresDoctorApproval),
          draftBody: parsed.draftBody,
        };
      }

      await prisma.aiUsageLog.create({
        data: {
          feature: AiFeature.EMAIL_TRIAGE,
          model: env.OPENAI_MODEL,
          promptTokens: completion.usage?.prompt_tokens ?? 0,
          completionTokens: completion.usage?.completion_tokens ?? 0,
          latencyMs: Date.now() - startedAt,
          status: 'SUCCESS',
        },
      });
    } catch (err) {
      console.warn('[AI Email Triage Fallback]', (err as Error).message);
    }
  }

  const settings = await prisma.clinicSettings.findFirst();
  const canAutoSend =
    Boolean(settings?.aiAutoSendAdminReplies) &&
    !classification.requiresDoctorApproval &&
    (classification.category === EmailCategory.ADMINISTRATIVE ||
      classification.category === EmailCategory.APPOINTMENT);

  const approvalStatus = canAutoSend ? AiApprovalStatus.AUTO_SENT : AiApprovalStatus.PENDING;

  await prisma.aiReplyLog.create({
    data: {
      emailMessageId: emailMsg.id,
      category: classification.category,
      urgency: classification.urgency,
      requiresDoctorApproval: classification.requiresDoctorApproval,
      approvalStatus,
      draftBody: classification.draftBody,
      safetyFlags: {
        emergencyDetected: classification.urgency === UrgencyLevel.EMERGENCY,
      },
    },
  });

  const nextConversationStatus =
    classification.urgency === UrgencyLevel.EMERGENCY
      ? ConversationStatus.ESCALATED
      : classification.requiresDoctorApproval
        ? ConversationStatus.PENDING_DOCTOR
        : canAutoSend
          ? ConversationStatus.RESOLVED
          : ConversationStatus.OPEN;

  await prisma.emailConversation.update({
    where: { id: emailMsg.conversationId },
    data: {
      category: classification.category,
      status: nextConversationStatus,
    },
  });

  if (canAutoSend) {
    await sendClinicEmail({
      to: emailMsg.fromEmail,
      subject: `Re: ${emailMsg.subject}`,
      text: classification.draftBody,
      patientId: emailMsg.conversation.patientId ?? undefined,
      eventType: 'AI_SUPPORT_REPLY',
    });

    await prisma.emailMessage.create({
      data: {
        conversationId: emailMsg.conversationId,
        direction: EmailDirection.OUTBOUND,
        fromEmail: env.SENDGRID_FROM_EMAIL,
        toEmail: emailMsg.fromEmail,
        subject: `Re: ${emailMsg.subject}`,
        bodyText: classification.draftBody,
        deliveryStatus: 'SENT',
      },
    });
  }
}
