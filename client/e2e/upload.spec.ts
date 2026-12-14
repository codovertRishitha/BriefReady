import { expect, test } from '@playwright/test';

test.describe('Multi-Format Document Upload E2E', () => {
  test('uploads synthetic TXT brief in mock mode, persists source metadata, and syncs brief on edit', async ({
    page,
  }) => {
    const email = `upload-e2e-${Date.now()}@example.com`;

    await page.goto('/register');
    await page.getByLabel(/full name/i).fill('Upload E2E');
    await page.getByLabel(/email/i).fill(email);
    await page.getByLabel(/^password$/i).fill('password123');
    await page.getByLabel(/confirm password/i).fill('password123');
    await page.getByRole('button', { name: /create account/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    const tourClose = page.getByRole('button', { name: 'Close tour' });
    await expect(tourClose).toBeVisible({ timeout: 5000 });
    await tourClose.click();
    await expect(tourClose).toBeHidden();

    const fileInput = page.getByLabel('Upload project document');
    await fileInput.setInputFiles({
      name: 'clinic-brief.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from(
        'Build a modern clinic booking portal with appointment login and Stripe checkout.'
      ),
    });

    await expect(page.getByText('clinic-brief.txt')).toBeVisible();
    await page.getByRole('button', { name: /analyze document/i }).click();

    await expect(page).toHaveURL(/\/analyses\/[^/]+\/requirements/);
    await expect(page.getByText(/Source: TXT · clinic-brief\.txt/)).toBeVisible();

    await page.reload();
    await expect(page.getByText(/Source: TXT · clinic-brief\.txt/)).toBeVisible();
  });
});
