import { test, expect } from '@playwright/test';

const API = process.env.E2E_API_URL || 'http://localhost:5001';

test.describe('Suite D: Appointment Rules & Concurrency', () => {
  test('prevents double booking on simultaneous requests for the same slot', async ({ request }) => {
    const tomorrow = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10);
    const slotsRes = await request.get(`${API}/api/appointments/public/slots?date=${tomorrow}`);
    const slotsJson = (await slotsRes.json()) as { slots: Array<{ startTime: string }> };
    test.skip(!slotsJson.slots?.length, 'No available slots on target test date');

    const targetSlot = slotsJson.slots[0].startTime;
    const payloadA = {
      fullName: 'Concurrent Patient A',
      email: `conc.a.${Date.now()}@example.com`,
      phone: '+919800000001',
      appointmentDate: tomorrow,
      startTime: targetSlot,
      type: 'IN_PERSON',
      consentGiven: true,
    };
    const payloadB = {
      ...payloadA,
      fullName: 'Concurrent Patient B',
      email: `conc.b.${Date.now()}@example.com`,
      phone: '+919800000002',
    };

    const [resA, resB] = await Promise.all([
      request.post(`${API}/api/appointments/public/book`, { data: payloadA }),
      request.post(`${API}/api/appointments/public/book`, { data: payloadB }),
    ]);

    const statuses = [resA.status(), resB.status()].sort();
    expect(statuses).toEqual([201, 409]);
  });

  test('rejects past dates', async ({ request }) => {
    const res = await request.get(`${API}/api/appointments/public/slots?date=2020-01-01`);
    const json = (await res.json()) as { available: boolean };
    expect(json.available).toBe(false);
  });
});
