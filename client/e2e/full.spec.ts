import { expect, test } from '@playwright/test';

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 720 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 },
  { name: 'narrow-mobile', width: 320, height: 568 },
] as const;

test.describe('Full Regression E2E Suite', () => {
  test('walks through Product Tour, 3-stage analysis workflow, Collaboration, Share Link, and Logout', async ({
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

    // Phase 6: Guided Product Tour auto-launches on first login
    const tourDialog = page.getByRole('dialog', { name: /Product Tour:/i });
    await expect(tourDialog).toBeVisible();
    await tourDialog.getByRole('button', { name: /Next/i }).click();
    await tourDialog.getByRole('button', { name: /Next/i }).click();
    await tourDialog.getByRole('button', { name: /Complete Chapter 1/i }).click();
    await expect(tourDialog).toBeHidden();
    await expect(page.getByRole('button', { name: /Continue Tutorial/i })).toBeVisible();

    // Empty history state
    await page.goto('/history');
    await expect(page.getByRole('heading', { name: /No matching analyses/i })).toBeVisible({
      timeout: 10000,
    });

    // Invalid short input on dashboard
    await page.goto('/dashboard');
    await page.getByLabel(/client request/i).fill('short');
    await page.getByRole('button', { name: /analyze request/i }).click();
    await expect(page.getByText(/at least 10 characters/i)).toBeVisible();

    // Valid submission -> Step 1: Requirement Analysis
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

    // Step 2: Clarification & Scope
    await page.getByRole('link', { name: /2\.\s*Clarification & Scope/i }).click();
    await expect(page).toHaveURL(/\/analyses\/[^/]+\/clarification/);

    // Resolve first clarification question and wait for state update
    await page.getByRole('button', { name: /mark resolved/i }).first().click();
    await expect(page.getByRole('button', { name: 'Resolved', exact: true }).first()).toBeVisible();

    // Open Client-Ready Clarification Composer, generate Email draft, edit & close
    await page.getByRole('button', { name: /compose message/i }).click();
    await page.getByRole('button', { name: /generate email draft/i }).click();
    await expect(page.getByLabel('Email subject')).toHaveValue(/Clothing Brand E-Commerce Store/);
    await page.getByLabel('Email subject').fill('Edited Subject — Clothing Store');
    await page.getByRole('button', { name: 'Close modal' }).click();

    // Create scoped share link on Clarification & Scope page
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

    // Close share modal before proceeding to Final Project Brief
    await page.getByRole('button', { name: 'Close modal' }).click();

    // Step 3: Final Project Brief (Preview by default -> switch to Edit Markdown)
    await page.getByRole('link', { name: /3\.\s*Final Project Brief/i }).click();
    await expect(page).toHaveURL(/\/analyses\/[^/]+\/brief/);
    await expect(page.getByRole('tab', { name: /Edit Markdown/i })).toBeVisible();
    await page.getByRole('tab', { name: /Edit Markdown/i }).click();

    const briefEditor = page.getByLabel('Editable final project brief');
    await expect(briefEditor).toHaveValue(/\*\*Product Catalog Pages\*\*/);
    await expect(briefEditor).toHaveValue(/\*\(Resolved\)\*/);
    await page.reload();
    await page.getByRole('tab', { name: /Edit Markdown/i }).click();
    await expect(page.getByLabel('Editable final project brief')).toHaveValue(/\*\(Resolved\)\*/);

    // Separate destination: Project Collaboration
    await page.getByRole('link', { name: /Project Collaboration/i }).click();
    await expect(page).toHaveURL(/\/analyses\/[^/]+\/collaboration/);
    await page.getByRole('tab', { name: /Discussion/i }).click();
    await expect(page.getByPlaceholder(/write a comment or clarification note/i)).toBeVisible();
    await page.getByRole('tab', { name: /Decisions/i }).click();
    await expect(page.getByPlaceholder(/decision rationale/i)).toBeVisible();

    // Logout & verify protected route redirects
    await page.getByRole('button', { name: /sign out/i }).click();
    await expect(page).toHaveURL(/\/login|\/$/);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });

  for (const vp of VIEWPORTS) {
    test(`responsive layout, Product Tour, and Workspaces modal fit cleanly at ${vp.name} (${vp.width}x${vp.height})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const email = `resp-${vp.name}-${Date.now()}@example.com`;

      await page.goto('/register');
      await page.getByLabel(/full name/i).fill('Responsive User');
      await page.getByLabel(/email/i).fill(email);
      await page.getByLabel(/^password$/i).fill('password123');
      await page.getByLabel(/confirm password/i).fill('password123');
      await page.getByRole('button', { name: /create account/i }).click();
      await expect(page).toHaveURL(/\/dashboard/);

      // Product Tour dialog must fit inside viewport without horizontal overflow
      const tourDialog = page.getByRole('dialog', { name: /Product Tour:/i });
      await expect(tourDialog).toBeVisible();
      const box = await tourDialog.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(vp.width + 2);
      expect(box!.y + box!.height).toBeLessThanOrEqual(vp.height + 2);

      // Escape key dismisses Product Tour cleanly
      await page.keyboard.press('Escape');
      await expect(tourDialog).toBeHidden();

      // Verify no horizontal overflow on Dashboard
      const overflowDash = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflowDash).toBe(false);

      // Navigate to Workspaces and open 4-stage Create Workspace modal
      await page.goto('/workspaces');
      await page.getByRole('button', { name: /New Workspace/i }).click();
      const wsModal = page.getByRole('dialog');
      await expect(wsModal).toBeVisible();
      const modalBox = await wsModal.boundingBox();
      expect(modalBox).not.toBeNull();
      expect(modalBox!.width).toBeLessThanOrEqual(vp.width + 2);
      expect(modalBox!.height).toBeLessThanOrEqual(vp.height + 2);
      await page.getByRole('button', { name: 'Close modal' }).click();
    });
  }
});
