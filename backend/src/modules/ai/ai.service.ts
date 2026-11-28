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

export async function runAppointmentAssistant(message: string): Promise<AiChatResult> {
  const startedAt = Date.now();
  const candidateDate = resolveNaturalDate(message);

  // Fallback deterministic assistant when OPENAI_API_KEY is not configured
  if (!openai) {
    const slotResult = await getAvailableSlotsForDate(candidateDate);
    const clinic = await prisma.clinicSettings.findFirst();
    const reply = slotResult.available
      ? `Here are the real available slots for ${slotResult.date} at ${clinic?.clinicName ?? 'MediFlow Clinic'} (${slotResult.slotDurationMinutes} min each). Please click a slot below and complete the booking form to confirm.`
      : `For ${slotResult.date}: ${slotResult.reason ?? 'No slots available.'} Please try another date.`;

    return {
      reply,
      suggestedDate: slotResult.date,
      suggestedSlots: slotResult.slots.slice(0, 8),
    };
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
    const slotResult = await getAvailableSlotsForDate(candidateDate);
    return {
      reply: `Here are the live available slots for ${slotResult.date}. Please select one to proceed.`,
      suggestedDate: slotResult.date,
      suggestedSlots: slotResult.slots.slice(0, 8),
    };
  }
}
