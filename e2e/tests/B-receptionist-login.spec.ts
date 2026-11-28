import { test, expect } from '@playwright/test';

const REC_ID = process.env.E2E_REC_USER_ID || 'REC-001';
const REC_PASS = process.env.E2E_REC_PASSWORD || 'Recept@123!';

test.describe('Suite B: Receptionist Login & Logout', () => {
  test('valid receptionist login and logout', async ({ page }) => {
    await page.goto('/admin/login');
    await page.fill('#userId', REC_ID);
    await page.fill('#password', REC_PASS);
    await page.click('button[type="submit"]');

    await expect(page).toHaveURL(/\/reception\/dashboard/);
    await expect(page.getByText('Receptionist Desk')).toBeVisible();

    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/admin\/login/);
  });

  test('invalid receptionist credentials show error', async ({ page }) => {
    await page.goto('/admin/login');
    await page.fill('#userId', 'UNKNOWN-REC-999');
    await page.fill('#password', 'InvalidPass123!');
    await page.click('button[type="submit"]');
    await expect(page.getByText(/Invalid User ID or password/i)).toBeVisible();
  });
});
