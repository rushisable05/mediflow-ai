import OpenAI from 'openai';
import { AiFeature } from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { getAvailableSlotsForDate, TimeSlot } from '../appointments/slots.service';

const openai = env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: env.OPENAI_API_KEY, maxRetries: 0, timeout: 4000 })
  : null;

export interface AiChatResult {
  reply: string;
  suggestedDate?: string;
  suggestedSlots?: TimeSlot[];
}

function resolveNaturalDate(message: string): string {
  const lower = message.toLowerCase();
  const isoMatch = message.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) return isoMatch[1];

  const now = new Date();
  if (lower.includes('tomorrow')) {
    now.setUTCDate(now.getUTCDate() + 1);
  } else if (lower.includes('day after')) {
    now.setUTCDate(now.getUTCDate() + 2);
  }
  return now.toISOString().slice(0, 10);
}

async function buildSmartFallbackReply(message: string): Promise<AiChatResult> {
  const lower = message.toLowerCase();
  const [clinic, doctor] = await Promise.all([
    prisma.clinicSettings.findFirst(),
    prisma.doctorProfile.findFirst({ include: { user: { select: { fullName: true } } } }),
  ]);

  const clinicName = clinic?.clinicName ?? 'MediFlow Care Clinic';
  const doctorName = doctor?.user.fullName ?? 'Dr. Aarav Sharma';
  const fee = doctor?.consultationFee ?? 500;

  if (/^(hi|hello|hey|namaste|hii)\b/.test(lower.trim())) {
    return {
      reply: `Hello! Welcome to ${clinicName}. I can help you check live appointment slots, clinic timings, consultation fee (₹${fee}), video consultations, or rescheduling. What would you like to know?`,
    };
  }

  if (lower.includes('timing') || lower.includes('hour') || lower.includes('open') || lower.includes('close') || lower.includes('sunday')) {
    return {
      reply: `${clinicName} is open Monday–Friday from 09:00 to 17:00 (lunch break 13:00–14:00) and Saturday from 09:00 to 14:00. The clinic is closed on Sundays.`,
    };
  }

  if (lower.includes('fee') || lower.includes('cost') || lower.includes('price') || lower.includes('charge')) {
    return {
      reply: `The consultation fee for ${doctorName} (${doctor?.qualifications ?? 'MBBS, MD'}) is ₹${fee} per visit (${clinic?.slotDurationMinutes ?? 15}-minute slot).`,
    };
  }

  if (lower.includes('address') || lower.includes('location') || lower.includes('where') || lower.includes('contact') || lower.includes('phone')) {
    return {
      reply: `${clinicName} is located at ${clinic?.address ?? '101 Health Avenue, Indiranagar, Bengaluru'}. Helpline: ${clinic?.phone ?? '+91-80-4000-1234'}.`,
    };
  }

  if (lower.includes('reschedule') || lower.includes('cancel') || lower.includes('change')) {
    return {
      reply: `To reschedule or cancel, open "Manage Booking" (/manage-appointment) and enter your Booking Reference (e.g. MF-2026-XXXXXX) along with your registered email or 10-digit mobile number.`,
    };
  }

  if (lower.includes('video') || lower.includes('online')) {
    return {
      reply: `We offer private, non-recorded Jitsi video consultations. Register at /register, select "Video" mode, and you will receive a direct HTTPS video link by email (plus an alert when the Doctor joins).`,
    };
  }

  if (lower.includes('register') || (lower.includes('how') && lower.includes('book'))) {
    return {
      reply: `New patients register once at /register (Full Name, Email, 10-digit Mobile) and then select an available date and time slot. Returning patients can book directly at /book using their registered details.`,
    };
  }

  if (lower.includes('queue') || lower.includes('token') || lower.includes('walk')) {
    return {
      reply: `Daily queue tokens (Q-001, Q-002...) are assigned at reception upon check-in or walk-in. You can view the live "Now Serving" token on the Home Page.`,
    };
  }

  const candidateDate = resolveNaturalDate(message);
  const slotResult = await getAvailableSlotsForDate(candidateDate);
  const reply = slotResult.available
    ? `Here are the live available slots for ${slotResult.date} at ${clinicName} (${slotResult.slotDurationMinutes} min each). Click a slot below to select it:`
    : `For ${slotResult.date}: ${slotResult.reason ?? 'No slots available.'} Please try another working day (Mon–Sat).`;

  return {
    reply,
    suggestedDate: slotResult.date,
    suggestedSlots: slotResult.slots.slice(0, 8),
  };
}

export async function runAppointmentAssistant(message: string): Promise<AiChatResult> {
  const startedAt = Date.now();
  const candidateDate = resolveNaturalDate(message);

  // Fallback deterministic assistant when OPENAI_API_KEY is not configured
  if (!openai) {
    return buildSmartFallbackReply(message);
  }

  try {
    let suggestedSlots: TimeSlot[] = [];
    let suggestedDate: string | undefined;

    const tools: OpenAI.Chat.Completions.ChatCompletionTool[] = [
      {
        type: 'function',
        function: {
          name: 'get_available_slots',
          description: 'Fetch real-time available appointment slots for a given YYYY-MM-DD date.',
          parameters: {
            type: 'object',
            properties: {
              date: { type: 'string', description: 'Date in YYYY-MM-DD format' },
            },
            required: ['date'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'get_clinic_info',
          description: 'Fetch clinic address, hours, fee, and booking rules.',
          parameters: { type: 'object', properties: {} },
        },
      },
    ];

    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      {
        role: 'system',
        content:
          'You are the MediFlow AI Clinic Appointment Assistant. Help patients check real slot availability and understand booking/rescheduling/cancellation rules. NEVER invent time slots, NEVER diagnose or prescribe, and remind patients they must personally select and confirm their booking.',
      },
      { role: 'user', content: message },
    ];

    const first = await openai.chat.completions.create({
      model: env.OPENAI_MODEL,
      messages,
      tools,
      tool_choice: 'auto',
    });

    const firstMsg = first.choices[0].message;
    messages.push(firstMsg);

    if (firstMsg.tool_calls && firstMsg.tool_calls.length > 0) {
      for (const call of firstMsg.tool_calls) {
        if (call.function.name === 'get_available_slots') {
          const args = JSON.parse(call.function.arguments || '{}') as { date?: string };
          const dateToCheck = args.date || candidateDate;
          const result = await getAvailableSlotsForDate(dateToCheck);
          suggestedDate = result.date;
          suggestedSlots = result.slots.slice(0, 8);
          messages.push({
            role: 'tool',
            tool_call_id: call.id,
            content: JSON.stringify(result),
          });
        } else if (call.function.name === 'get_clinic_info') {
          const [clinic, doctor] = await Promise.all([
            prisma.clinicSettings.findFirst(),
            prisma.doctorProfile.findFirst({ include: { user: { select: { fullName: true } } } }),
          ]);
          messages.push({
            role: 'tool',
            tool_call_id: call.id,
            content: JSON.stringify({ clinic, doctor }),
          });
        }
      }

      const second = await openai.chat.completions.create({
        model: env.OPENAI_MODEL,
        messages,
      });

      await prisma.aiUsageLog.create({
        data: {
          feature: AiFeature.APPOINTMENT_ASSISTANT,
          model: env.OPENAI_MODEL,
          promptTokens: (first.usage?.prompt_tokens ?? 0) + (second.usage?.prompt_tokens ?? 0),
          completionTokens:
            (first.usage?.completion_tokens ?? 0) + (second.usage?.completion_tokens ?? 0),
          latencyMs: Date.now() - startedAt,
          status: 'SUCCESS',
        },
      });

      return {
        reply: second.choices[0].message.content || 'Please select an available slot below.',
        suggestedDate,
        suggestedSlots,
      };
    }

    await prisma.aiUsageLog.create({
      data: {
        feature: AiFeature.APPOINTMENT_ASSISTANT,
        model: env.OPENAI_MODEL,
        promptTokens: first.usage?.prompt_tokens ?? 0,
        completionTokens: first.usage?.completion_tokens ?? 0,
        latencyMs: Date.now() - startedAt,
        status: 'SUCCESS',
      },
    });

    return {
      reply: firstMsg.content || 'How can I help with your appointment today?',
      suggestedDate,
      suggestedSlots,
    };
  } catch (err) {
    console.error('[AI Assistant Error]', (err as Error).message);
    return buildSmartFallbackReply(message);
  }
}

export async function summarizePatientHistory(
  patientId: string
): Promise<{ summary: string; source: 'AI' | 'FALLBACK' }> {
  const [patient, consultations, totalAppointments] = await Promise.all([
    prisma.patient.findUnique({
      where: { id: patientId },
      select: { fullName: true, publicRef: true, gender: true },
    }),
    prisma.consultation.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
      take: 15,
      include: {
        appointment: { select: { appointmentDate: true, startTime: true, type: true } },
        doctor: { select: { fullName: true } },
      },
    }),
    prisma.appointment.count({ where: { patientId } }),
  ]);

  if (!patient) {
    throw Object.assign(new Error('Patient not found'), { statusCode: 404 });
  }

  if (consultations.length === 0) {
    return {
      summary: `${patient.fullName} (${patient.publicRef}) has ${totalAppointments} appointment(s) on record and no completed consultation notes yet.`,
      source: 'FALLBACK',
    };
  }

  const latest = consultations[0];
  const fallbackLines = [
    `• Patient: ${patient.fullName} (${patient.publicRef}) — ${totalAppointments} total visit(s), ${consultations.length} consultation record(s).`,
    `• Latest Visit (${latest.appointment.appointmentDate.toISOString().slice(0, 10)} with Dr. ${latest.doctor.fullName}): ${latest.chiefComplaint}${latest.diagnosis ? ` — Diagnosis: ${latest.diagnosis}` : ''}.`,
    `• Recent Prescriptions: ${
      consultations
        .slice(0, 3)
        .map((c) => c.prescription?.split('\n')[0]?.trim())
        .filter(Boolean)
        .join(' | ') || 'None recorded'
    }.`,
    latest.followUpDate
      ? `• Next Scheduled Follow-up: ${latest.followUpDate.toISOString().slice(0, 10)}.`
      : '• Follow-up: None scheduled.',
  ];
  const fallbackSummary = fallbackLines.join('\n');

  if (!env.OPENAI_API_KEY) {
    return { summary: fallbackSummary, source: 'FALLBACK' };
  }

  const startedAt = Date.now();
  try {
    const openai = new OpenAI({ apiKey: env.OPENAI_API_KEY });
    const historyText = consultations
      .map(
        (c, i) =>
          `${i + 1}. Date: ${c.appointment.appointmentDate.toISOString().slice(0, 10)} | Doctor: Dr. ${
            c.doctor.fullName
          } | Complaint: ${c.chiefComplaint} | Diagnosis: ${c.diagnosis || 'N/A'} | Rx: ${
            c.prescription || 'N/A'
          } | Notes: ${c.clinicalNotes} | Follow-up: ${
            c.followUpDate ? c.followUpDate.toISOString().slice(0, 10) : 'None'
          }`
      )
      .join('\n');

    const completion = await openai.chat.completions.create({
      model: env.OPENAI_MODEL,
      messages: [
        {
          role: 'system',
          content:
            'You are a clinical assistant summarizing a patient’s past clinic records for the attending doctor. Output 3-5 concise bullet points covering: visit history, recurring complaints/diagnoses, key medications prescribed, and any follow-up status. Be strictly factual based only on the provided records.',
        },
        {
          role: 'user',
          content: `Patient: ${patient.fullName} (${patient.publicRef}), Total Visits: ${totalAppointments}\n\nRecords:\n${historyText}`,
        },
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

    return {
      summary: completion.choices[0].message.content?.trim() || fallbackSummary,
      source: 'AI',
    };
  } catch (err) {
    console.error('[AI History Summary Error]', (err as Error).message);
    return { summary: fallbackSummary, source: 'FALLBACK' };
  }
}

export async function generateFollowUpReminderMessage(params: {
  patientName: string;
  doctorName: string;
  followUpDate: string;
  chiefComplaint: string;
  diagnosis?: string | null;
}): Promise<{ subject: string; body: string }> {
  const bookingUrl = `${env.FRONTEND_URL.replace(/\/$/, '')}/book`;
  const subject = `Follow-up Checkup Reminder (${params.followUpDate}) — MediFlow Care Clinic`;
  const fallbackBody = `Dear ${params.patientName},\n\nThis is a friendly reminder from MediFlow Care Clinic that Dr. ${params.doctorName} recommended a follow-up visit on ${params.followUpDate}${
    params.diagnosis ? ` regarding ${params.diagnosis}` : ''
  }.\n\nYou can book your follow-up slot online in under 60 seconds here:\n${bookingUrl}\n\nWishing you continued good health!\nMediFlow Care Clinic`;

  if (!env.OPENAI_API_KEY) {
    return { subject, body: fallbackBody };
  }

  try {
    const openai = new OpenAI({ apiKey: env.OPENAI_API_KEY });
    const completion = await openai.chat.completions.create({
      model: env.OPENAI_MODEL,
      messages: [
        {
          role: 'system',
          content:
            'Write a short, warm, professional clinic follow-up reminder email (under 90 words). Include the patient name, doctor name, follow-up date, and the provided booking URL. Do not give new medical advice.',
        },
        {
          role: 'user',
          content: `Patient: ${params.patientName}\nDoctor: Dr. ${params.doctorName}\nFollow-up Date: ${params.followUpDate}\nComplaint: ${params.chiefComplaint}\nDiagnosis: ${params.diagnosis || 'N/A'}\nBooking URL: ${bookingUrl}`,
        },
      ],
    });

    return {
      subject,
      body: completion.choices[0].message.content?.trim() || fallbackBody,
    };
  } catch (err) {
    console.error('[AI FollowUp Reminder Error]', (err as Error).message);
    return { subject, body: fallbackBody };
  }
}
