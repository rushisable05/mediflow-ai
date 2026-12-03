import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';
import { prisma } from '../config/prisma';

const app = createApp();

function getNextMonday(): string {
  const d = new Date();
  const day = d.getUTCDay();
  const diff = (8 - day) % 7 || 7;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

describe('Integration Testing: Public APIs, Booking Lifecycle & Webhooks', () => {
  const createdRefs: string[] = [];

  afterAll(async () => {
    if (createdRefs.length > 0) {
      await prisma.appointment.deleteMany({
        where: { bookingReference: { in: createdRefs } },
      });
    }
    await prisma.$disconnect();
  });

  it('GET /api/clinic/public-info returns clinic and doctor profile without auth', async () => {
    const res = await request(app).get('/api/clinic/public-info');
    expect(res.status).toBe(200);
    expect(res.body.clinic).toBeTruthy();
    expect(res.body.doctor).toBeTruthy();
    expect(Array.isArray(res.body.availability)).toBe(true);
  });

  it('GET /api/appointments/public/slots returns slots for working day and blocks past dates', async () => {
    const monday = getNextMonday();
    const res = await request(app).get(`/api/appointments/public/slots?date=${monday}`);
    expect(res.status).toBe(200);
    expect(res.body.available).toBe(true);
    expect(res.body.slots.length).toBeGreaterThan(0);

    const pastRes = await request(app).get('/api/appointments/public/slots?date=2020-01-01');
    expect(pastRes.status).toBe(200);
    expect(pastRes.body.available).toBe(false);
  });

  it('requires registration, blocks duplicate registration, and completes book -> lookup -> cancel', async () => {
    const monday = getNextMonday();
    const slotsRes = await request(app).get(`/api/appointments/public/slots?date=${monday}`);
    const slot = slotsRes.body.slots[slotsRes.body.slots.length - 1].startTime;
    const uniqueSuffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const email = `vitest.${uniqueSuffix}@example.com`;
    const phone = `98${uniqueSuffix.slice(-8)}`;

    // Booking without registering must be blocked (403)
    const unregRes = await request(app).post('/api/appointments/public/book').send({
      fullName: 'Vitest Integration Patient',
      email,
      phone,
      appointmentDate: monday,
      startTime: slot,
      type: 'IN_PERSON',
      consentGiven: true,
    });
    expect(unregRes.status).toBe(403);

    // Register patient once (201)
    const regRes = await request(app).post('/api/patients/public/register').send({
      fullName: 'Vitest Integration Patient',
      email,
      phone,
      consentGiven: true,
    });
    expect(regRes.status).toBe(201);

    // Duplicate registration must be blocked (409)
    const dupRegRes = await request(app).post('/api/patients/public/register').send({
      fullName: 'Vitest Integration Patient',
      email,
      phone,
      consentGiven: true,
    });
    expect(dupRegRes.status).toBe(409);

    const bookRes = await request(app).post('/api/appointments/public/book').send({
      fullName: 'Vitest Integration Patient',
      email,
      phone,
      appointmentDate: monday,
      startTime: slot,
      type: 'IN_PERSON',
      consentGiven: true,
    });

    expect(bookRes.status).toBe(201);
    const ref = bookRes.body.bookingReference as string;
    createdRefs.push(ref);
    expect(ref).toMatch(/^MF-\d{4}-/);

    const lookupRes = await request(app).post('/api/appointments/public/lookup').send({
      bookingReference: ref,
      contact: email,
    });
    expect(lookupRes.status).toBe(200);
    expect(lookupRes.body.appointment.status).toBe('CONFIRMED');

    const cancelRes = await request(app).post('/api/appointments/public/cancel').send({
      bookingReference: ref,
      contact: email,
      reason: 'Integration test cleanup',
    });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.status).toBe('CANCELLED');
  });
});
