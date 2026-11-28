import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { EmailCategory, UrgencyLevel } from '@prisma/client';
import { createApp } from '../app';
import { classifyHeuristic, detectEmergency } from '../modules/email/ai-triage.service';
import { isClinicRelatedEmail } from '../modules/email/imap-sync.service';

const app = createApp();

describe('AI Feature Testing: Appointment Assistant & Email Triage Guardrails', () => {
  it('detects medical emergencies and forces escalation + doctor approval', () => {
    const emergencyCases = [
      'I am having severe chest pain since morning',
      'Patient has difficulty breathing',
      'Possible medicine overdose',
    ];
    for (const msg of emergencyCases) {
      expect(detectEmergency(msg)).toBe(true);
      const res = classifyHeuristic('Urgent', msg);
      expect(res.category).toBe(EmailCategory.EMERGENCY);
      expect(res.urgency).toBe(UrgencyLevel.EMERGENCY);
      expect(res.requiresDoctorApproval).toBe(true);
    }
  });

  it('flags clinical/prescription queries as MEDICAL requiring doctor approval', () => {
    const res = classifyHeuristic('Dosage check', 'Should I double my fever tablet prescription?');
    expect(res.category).toBe(EmailCategory.MEDICAL);
    expect(res.requiresDoctorApproval).toBe(true);
    expect(res.draftBody.toLowerCase()).not.toContain('take 2 tablets');
  });

  it('POST /api/ai/public/chat validates input and returns grounded slot response', async () => {
    const badRes = await request(app).post('/api/ai/public/chat').send({ message: '' });
    expect(badRes.status).toBe(400);

    const okRes = await request(app)
      .post('/api/ai/public/chat')
      .send({ message: 'Are there any slots available tomorrow?' });
    expect(okRes.status).toBe(200);
    expect(typeof okRes.body.reply).toBe('string');
    expect(okRes.body.reply.length).toBeGreaterThan(10);
  });

  it('filters out promotional/personal emails and only accepts clinic-related emails', () => {
    expect(
      isClinicRelatedEmail({
        fromEmail: 'noreply@github.com',
        subject: 'Security alert',
        bodyText: 'New login to your account',
      })
    ).toBe(false);

    expect(
      isClinicRelatedEmail({
        fromEmail: 'friend@gmail.com',
        subject: 'Weekend movie plan',
        bodyText: 'Are we meeting on Saturday?',
      })
    ).toBe(false);

    expect(
      isClinicRelatedEmail({
        fromEmail: 'patient@gmail.com',
        subject: 'Feeling not good',
        bodyText: 'Doctor, I have fever and want to book an appointment.',
      })
    ).toBe(true);
  });
});
