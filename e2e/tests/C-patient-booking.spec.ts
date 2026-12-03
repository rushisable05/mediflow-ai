import { test, expect } from '@playwright/test';

function getNextWorkingDate(offsetDays = 1): string {
  const d = new Date(Date.now() + offsetDays * 86400_000);
  if (d.getUTCDay() === 0) {
    d.setUTCDate(d.getUTCDate() + 1); // Skip Sunday (clinic closed)
  }
  return d.toISOString().slice(0, 10);
}

test.describe('Suite C: Public Patient Registration & Booking', () => {
  test('patient registers once and books an appointment without login', async ({ page }) => {
    await page.goto('/register');

    const uniquePhone = `9${String(Date.now()).slice(-9)}`;
    await page.fill('input[placeholder="Priya Nair"]', 'E2E Test Patient');
    await page.fill('input[placeholder="priya@example.com"]', `e2e.${Date.now()}@example.com`);
    await page.fill('input[placeholder="9876543210"]', uniquePhone);
    await page.check('input[type="checkbox"]');
    await page.click('button[type="submit"]');

    await expect(page.getByText(/Registered:/)).toBeVisible({ timeout: 10_000 });

    const workingDate = getNextWorkingDate(1);
    await page.fill('input[type="date"]', workingDate);

    const firstSlot = page
      .locator('form button[type="button"]')
      .filter({ hasText: /^\d{2}:\d{2}$/ })
      .first();
    await expect(firstSlot).toBeVisible({ timeout: 10_000 });
    await firstSlot.click();

    await page.click('button[type="submit"]');

    await expect(page.getByText('Registration & Booking Complete')).toBeVisible({ timeout: 10_000 });
  });
});
