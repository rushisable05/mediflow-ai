import { describe, it, expect } from 'vitest';
import { EmailCategory, UrgencyLevel } from '@prisma/client';
import { classifyHeuristic, detectEmergency } from '../modules/email/ai-triage.service';

describe('Hybrid AI Email Triage Safety Guardrails', () => {
  it('detects emergency symptoms and escalates immediately', () => {
    expect(detectEmergency('Patient has severe chest pain and difficulty breathing')).toBe(true);
    const result = classifyHeuristic('Urgent help', 'I am having severe chest pain');
    expect(result.category).toBe(EmailCategory.EMERGENCY);
    expect(result.urgency).toBe(UrgencyLevel.EMERGENCY);
    expect(result.requiresDoctorApproval).toBe(true);
  });

  it('requires doctor approval for medical/prescription queries', () => {
    const result = classifyHeuristic('Medicine question', 'Can I change my tablet dosage?');
    expect(result.category).toBe(EmailCategory.MEDICAL);
    expect(result.requiresDoctorApproval).toBe(true);
  });

  it('classifies appointment inquiries without doctor approval flag', () => {
    const result = classifyHeuristic('Reschedule', 'How do I reschedule my appointment?');
    expect(result.category).toBe(EmailCategory.APPOINTMENT);
    expect(result.requiresDoctorApproval).toBe(false);
  });
});
