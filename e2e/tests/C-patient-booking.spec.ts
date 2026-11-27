import { test, expect } from '@playwright/test';

test.describe('Suite C: Public Patient No-Login Booking', () => {
  test('patient books an appointment without login and receives booking reference', async ({ page }) => {
    await page.goto('/book');

    await page.fill('input[placeholder="Priya Nair"]', 'E2E Test Patient');
    await page.fill('input[placeholder="priya@example.com"]', `e2e.${Date.now()}@example.com`);
    await page.fill('input[placeholder="+919876543210"]', '+919999888877');

    // Pick tomorrow to ensure working slots
    const tomorrow = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
    await page.fill('input[type="date"]', tomorrow);

    const firstSlot = page.locator('form button[type="button"]').filter({ hasText: /^\d{2}:\d{2}$/ }).first();
    await firstSlot.click();

    await page.check('input[type="checkbox"]');
    await page.click('button[type="submit"]');
    await page.getByRole('button', { name: 'Confirm Appointment' }).click();

    await expect(page.getByText('Appointment Confirmed')).toBeVisible();
    const refText = await page.getByTestId('booking-reference').textContent();
    expect(refText).toMatch(/^MF-\d{4}-[A-F0-9]+$/);
  });
});
