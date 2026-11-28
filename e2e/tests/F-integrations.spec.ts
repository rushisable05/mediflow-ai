import { test, expect } from '@playwright/test';

const API = process.env.E2E_API_URL || 'http://localhost:5001';

test.describe('Suite F: External Integrations & Monitoring', () => {
  test('SendGrid inbound webhook accepts email and prevents duplicates', async ({ request }) => {
    const msgId = `<e2e-${Date.now()}@example.com>`;
    const token = process.env.SENDGRID_INBOUND_WEBHOOK_TOKEN || 'dev_inbound_webhook_token';

    const first = await request.post(`${API}/api/email/webhooks/inbound?token=${token}`, {
      form: {
        from: 'patient.e2e@example.com',
        to: 'clinic@example.com',
        subject: 'Clinic Timings',
        text: 'What are the clinic working hours on Saturday?',
        'Message-ID': msgId,
      },
    });
    expect(first.status()).toBe(202);

    const duplicate = await request.post(`${API}/api/email/webhooks/inbound?token=${token}`, {
      form: {
        from: 'patient.e2e@example.com',
        to: 'clinic@example.com',
        subject: 'Clinic Timings',
        text: 'What are the clinic working hours on Saturday?',
        'Message-ID': msgId,
      },
    });
    const dupBody = (await duplicate.json()) as { status: string };
    expect(dupBody.status).toBe('duplicate_ignored');
  });

  test('Sentry controlled test endpoint reports error in non-production', async ({ request }) => {
    const res = await request.get(`${API}/api/health/sentry-test`);
    expect(res.status()).toBe(500);
  });
});
