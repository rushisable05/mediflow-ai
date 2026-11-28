import { test, expect } from '@playwright/test';

const DOCTOR_ID = process.env.SEED_DOCTOR_USER_ID || 'DOC-001';
const DOCTOR_PASS = process.env.SEED_DOCTOR_PASSWORD || 'Doctor@123!';

test.describe('Suite A: Doctor Login & Session Security', () => {
  test('valid doctor login, protected route access, and logout', async ({ page }) => {
    await page.goto('/admin/login');
    await page.fill('#userId', DOCTOR_ID);
    await page.fill('#password', DOCTOR_PASS);
    await page.click('button[type="submit"]');

    await expect(page).toHaveURL(/\/doctor\/dashboard/);
    await expect(page.getByText('Doctor Admin Portal')).toBeVisible();

    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/admin\/login/);

    await page.goto('/doctor/dashboard');
    await expect(page).toHaveURL(/\/admin\/login/);
  });

  test('rejects invalid password and invalid User ID', async ({ page }) => {
    await page.goto('/admin/login');
    await page.fill('#userId', 'NONEXISTENT-DOC');
    await page.fill('#password', 'WrongPassword999!');
    await page.click('button[type="submit"]');
    await expect(page.getByText(/Invalid User ID or password/i)).toBeVisible();

    await page.fill('#userId', 'UNKNOWN-999');
    await page.fill('#password', DOCTOR_PASS);
    await page.click('button[type="submit"]');
    await expect(page.getByText(/Invalid User ID or password/i)).toBeVisible();
  });
});
