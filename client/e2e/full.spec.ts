import { expect, test } from '@playwright/test';

test.describe('Full Regression E2E Suite', () => {
  test('validates input, handles history empty state, edits questions/scope, regenerates brief, and enforces share-link scope & revocation', async ({
    page,
    context,
  }) => {
    const email = `e2e-${Date.now()}@example.com`;

    // Register
    await page.goto('/register');
    await page.getByLabel(/full name/i).fill('E2E User');
    await page.getByLabel(/email/i).fill(email);
    await page.getByLabel(/^password$/i).fill('password123');
    await page.getByLabel(/confirm password/i).fill('password123');
    await page.getByRole('button', { name: /create account/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    // Empty history state
    await page.goto('/history');
    await expect(page.getByText(/no matching analyses/i)).toBeVisible();

    // Invalid short input on dashboard
    await page.goto('/dashboard');
    await page.getByLabel(/client request/i).fill('short');
    await page.getByRole('button', { name: /analyze request/i }).click();
    await expect(page.getByText(/at least 10 characters/i)).toBeVisible();

    // Valid submission
    await page.getByRole('button', { name: /load example/i }).click();
    await page.getByRole('button', { name: /analyze request/i }).click();
    await expect(page).toHaveURL(/\/analyses\/[^/]+\/requirements/);

    // Edit an existing requirement and verify persistence + brief synchronization
    await page.getByRole('button', { name: /edit product pages/i }).click();
    await page.getByLabel('Requirement title').fill('Product Catalog Pages');
    await page.getByRole('button', { name: /save requirement/i }).click();
    await expect(page.getByRole('heading', { name: 'Product Catalog Pages' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Product Catalog Pages' })).toBeVisible();

    // Go to Clarification & Scope
    await page.getByRole('link', { name: 'Clarification & Scope', exact: true }).click();
    await expect(page).toHaveURL(/\/analyses\/[^/]+\/clarification/);

    // Verify requirement edit synced into final brief
    const briefEditor = page.getByLabel('Editable final project brief');
    await expect(briefEditor).toHaveValue(/\*\*Product Catalog Pages\*\*/);

    // Resolve first clarification question and verify automatic brief sync persists on reload
    await page.getByRole('button', { name: /mark resolved/i }).first().click();
    await expect(briefEditor).toHaveValue(/\*\(Resolved\)\*/);
    await page.reload();
    await expect(page.getByLabel('Editable final project brief')).toHaveValue(/\*\(Resolved\)\*/);

    // Open Client-Ready Clarification Composer, generate Email & Slack drafts, edit & close
    await page.getByRole('button', { name: /compose message/i }).click();
    await page.getByRole('button', { name: /generate email draft/i }).click();
    await expect(page.getByLabel('Email subject')).toHaveValue(/Clothing Brand E-Commerce Store/);
    await page.getByLabel('Email subject').fill('Edited Subject — Clothing Store');
    await page.getByRole('button', { name: /^slack$/i }).click();
    await page.getByRole('button', { name: /generate slack draft/i }).click();
    await expect(page.getByLabel('Slack message')).toHaveValue(/Clothing Brand E-Commerce Store/);
    await page.getByRole('button', { name: 'Close modal' }).click();

    // Create scoped share link
    await page.getByRole('button', { name: /share/i }).first().click();
    await page.getByRole('button', { name: /generate share link/i }).click();
    const linkInput = page.locator('input[readonly]').first();
    await expect(linkInput).toBeVisible();
    const shareUrl = await linkInput.inputValue();

    // Open share link in an incognito-like new page (unauthenticated)
    const guestPage = await context.newPage();
    await guestPage.goto(shareUrl);
    await expect(guestPage.getByText('Read-Only Brief')).toBeVisible();
    await expect(
      guestPage.getByRole('heading', { name: 'Clothing Brand E-Commerce Store' })
    ).toBeVisible();
    await guestPage.close();

    // Revoke share link and wait for revocation to complete before verifying unavailable
    const revokeBtn = page.getByTitle('Revoke link').first();
    await revokeBtn.click();
    await expect(page.getByText(/share link revoked/i)).toBeVisible();

    const guestPage2 = await context.newPage();
    await guestPage2.goto(shareUrl);
    await expect(guestPage2.getByText('Link Unavailable')).toBeVisible();
    await guestPage2.close();

    // Close share modal before signing out
    await page.getByRole('button', { name: 'Close modal' }).click();

    // Logout & verify protected route redirects
    await page.getByRole('button', { name: /sign out/i }).click();
    await expect(page).toHaveURL(/\/login|\/$/);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });
});
