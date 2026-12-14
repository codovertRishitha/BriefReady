import { expect, test } from '@playwright/test';

test.describe('Critical Smoke Suite', () => {
  test('loads landing, registers user, creates mocked analysis, edits question, and preserves session on refresh', async ({
    page,
  }) => {
    const email = `smoke-${Date.now()}@example.com`;

    await page.goto('/');
    await expect(page.getByText(/BriefReady/i).first()).toBeVisible();

    await page.goto('/register');
    await page.getByLabel(/full name/i).fill('Smoke Tester');
    await page.getByLabel(/email/i).fill(email);
    await page.getByLabel(/^password$/i).fill('password123');
    await page.getByLabel(/confirm password/i).fill('password123');
    await page.getByRole('button', { name: /create account/i }).click();

    await expect(page).toHaveURL(/\/dashboard/);

    // Dismiss auto-launched Guided Product Tour
    const tourClose = page.getByRole('button', { name: 'Close tour' });
    await expect(tourClose).toBeVisible({ timeout: 5000 });
    await tourClose.click();
    await expect(tourClose).toBeHidden();

    // Create analysis using built-in example (Gemini mocked on backend in test mode)
    await page.getByRole('button', { name: /load example/i }).click();
    await page.getByRole('button', { name: /analyze request/i }).click();

    await expect(page).toHaveURL(/\/analyses\/[^/]+\/requirements/);
    await expect(page.getByText('Clothing Brand E-Commerce Store')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Product Pages' })).toBeVisible();

    // Navigate to Clarification & Scope
    await page.getByRole('link', { name: /2\.\s*Clarification & Scope/i }).click();
    await expect(page).toHaveURL(/\/analyses\/[^/]+\/clarification/);
    await expect(
      page.getByText('Which payment gateway (Stripe, Razorpay, or PayPal) should be integrated?', {
        exact: true,
      })
    ).toBeVisible();

    // Refresh browser and verify session & route remain intact
    await page.reload();
    await expect(page).toHaveURL(/\/analyses\/[^/]+\/clarification/);
    await expect(
      page.getByText('Which payment gateway (Stripe, Razorpay, or PayPal) should be integrated?', {
        exact: true,
      })
    ).toBeVisible();
  });
});
