import { test, expect } from '@playwright/test';

const API = process.env.E2E_API_URL || 'http://localhost:5001';

test.describe('Suite E: Backend & Frontend Role Permissions', () => {
  test('unauthenticated visitor cannot access protected admin APIs', async ({ request }) => {
    for (const endpoint of ['/api/staff', '/api/analytics/summary', '/api/consultations/patient/123']) {
      const res = await request.get(`${API}${endpoint}`);
      expect(res.status()).toBe(401);
    }
  });

  test('unauthenticated visitor is redirected from admin dashboards', async ({ page }) => {
    await page.goto('/doctor/dashboard');
    await expect(page).toHaveURL(/\/admin\/login/);
  });
});
