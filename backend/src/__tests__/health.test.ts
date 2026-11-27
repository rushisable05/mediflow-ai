import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';

describe('Health Check API', () => {
  it('GET /api/health returns 200 ok', async () => {
    const app = createApp();
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('mediflow-backend');
  });

  it('GET /api/unknown returns 404', async () => {
    const app = createApp();
    const res = await request(app).get('/api/unknown');

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Not Found');
  });
});
