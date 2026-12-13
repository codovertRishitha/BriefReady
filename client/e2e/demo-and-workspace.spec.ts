import { expect, test } from '@playwright/test';

test.describe('Judge Demo & Shared Workspace E2E', () => {
  test('launches isolated judge demo, uses shared workspace, and resets demo data', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /try judge demo/i }).click();

    await expect(page).toHaveURL(/\/analyses\/[a-f0-9]+\/clarification/);
    await expect(page.getByText(/Judge Demo Mode/i)).toBeVisible();
    await expect(page.getByText(/Section D — Shared Project Workspace/i)).toBeVisible();

    await page.getByRole('button', { name: /create invite link/i }).click();
    await expect(page.getByLabel('Generated invitation link')).toBeVisible();

    await page
      .getByPlaceholder(/write a comment or clarification note/i)
      .fill('E2E judge workspace comment');
    await page.getByRole('button', { name: /post comment/i }).click();
    await expect(page.getByText('E2E judge workspace comment')).toBeVisible();

    await page.getByRole('button', { name: /reset demo data/i }).click();
    await expect(page.getByText(/Judge demo workspace reset/i)).toBeVisible();
  });
});
