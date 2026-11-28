import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';

const app = createApp();

describe('Security Testing: RBAC, CSRF, Validation & Webhook Auth', () => {
  it('blocks unauthenticated access to all protected admin & clinical endpoints', async () => {
    const protectedEndpoints = [
      ['get', '/api/staff'],
      ['get', '/api/staff/audit-logs'],
      ['get', '/api/analytics/summary'],
      ['get', '/api/consultations/patient/00000000-0000-0000-0000-000000000000'],
      ['get', '/api/queue/today'],
      ['get', '/api/patients'],
      ['get', '/api/notifications'],
    ] as const;

    for (const [method, url] of protectedEndpoints) {
      const res = await request(app)[method](url);
      expect(res.status).toBe(401);
    }
  });

  it('enforces DOCTOR-only RBAC: receptionist gets 403 on doctor-only routes', async () => {
    const agent = request.agent(app);

    const loginRes = await agent.post('/api/auth/login').send({
      userId: 'REC-001',
      password: process.env.E2E_REC_PASSWORD || 'Recept@123!',
    });

    if (loginRes.status === 200) {
      const staffRes = await agent.get('/api/staff');
      expect(staffRes.status).toBe(403);

      const analyticsRes = await agent.get('/api/analytics/summary');
      expect(analyticsRes.status).toBe(403);

      const consultRes = await agent.get(
        '/api/consultations/patient/00000000-0000-0000-0000-000000000000'
      );
      expect(consultRes.status).toBe(403);
    }
  });

  it('enforces CSRF protection on state-changing authenticated endpoints', async () => {
    const agent = request.agent(app);
    const loginRes = await agent.post('/api/auth/login').send({
      userId: process.env.SEED_DOCTOR_USER_ID || 'DOC-001',
      password: process.env.SEED_DOCTOR_PASSWORD || 'Doctor@123!',
    });
    expect(loginRes.status).toBe(200);

    // POST without x-csrf-token must be rejected with 403
    const noCsrfRes = await agent.post('/api/queue/call-next').send({});
    expect(noCsrfRes.status).toBe(403);
  });

  it('enforces DPDP consent and rejects unverified SendGrid webhook tokens', async () => {
    const noConsentRes = await request(app).post('/api/appointments/public/book').send({
      fullName: 'Test User',
      email: 'test@example.com',
      phone: '+919800000000',
      appointmentDate: '2026-12-01',
      startTime: '10:00',
      consentGiven: false,
    });
    expect(noConsentRes.status).toBe(400);

    const badWebhook = await request(app)
      .post('/api/email/webhooks/inbound?token=wrong_token')
      .send({ from: 'x@example.com', text: 'hello' });
    expect(badWebhook.status).toBe(401);
  });
});
