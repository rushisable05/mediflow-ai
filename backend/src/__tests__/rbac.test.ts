import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';

describe('Backend RBAC & Route Protection', () => {
  const app = createApp();

  it('blocks unauthenticated access to protected staff routes', async () => {
    const res = await request(app).get('/api/staff');
    expect(res.status).toBe(401);
  });

  it('blocks unauthenticated access to medical consultations', async () => {
    const res = await request(app).get('/api/consultations/patient/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(401);
  });

  it('blocks unauthenticated access to doctor analytics', async () => {
    const res = await request(app).get('/api/analytics/summary');
    expect(res.status).toBe(401);
  });

  it('allows public CSRF token fetch', async () => {
    const res = await request(app).get('/api/auth/csrf-token');
    expect(res.status).toBe(200);
    expect(typeof res.body.csrfToken).toBe('string');
  });
});
