import { expect, test } from '@playwright/test';

test('dark mode: cycle, persistence across reload and navigation', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const html = page.locator('html');
  const toggle = page.locator('header button[aria-label^="Theme:"]');

  await expect(toggle).toHaveAttribute('aria-label', 'Theme: System (light). Switch to Light.');
  await expect(html).not.toHaveClass(/\bdark\b/);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-label', 'Theme: Light (light). Switch to Dark.');
  await expect(html).not.toHaveClass(/\bdark\b/);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-label', 'Theme: Dark (dark). Switch to System.');
  await expect(html).toHaveClass(/\bdark\b/);
  await expect(html).toHaveCSS('color-scheme', 'dark');

  await page.reload();
  await expect(html).toHaveClass(/\bdark\b/);
  await expect(html).toHaveCSS('color-scheme', 'dark');
  await expect(page.locator('header button[aria-label^="Theme:"]')).toHaveAttribute(
    'aria-label',
    'Theme: Dark (dark). Switch to System.',
  );

  await page.getByRole('button', { name: 'Guide', exact: true }).click();
  await expect(html).toHaveClass(/\bdark\b/);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Privacy', exact: true }).click();
  await expect(html).toHaveClass(/\bdark\b/);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();

  // Back to light through the toggle on the privacy page.
  const privacyToggle = page.locator('header button[aria-label^="Theme:"]');
  await privacyToggle.click();
  await expect(html).not.toHaveClass(/\bdark\b/);
  await expect(privacyToggle).toHaveAttribute(
    'aria-label',
    'Theme: System (light). Switch to Light.',
  );
});

test('keyboard-only: skip link, load the sample, merge and reach the downloads', async ({
  page,
}) => {
  await page.goto('/');

  await page.keyboard.press('Tab');
  const skipLink = page.locator('a.skip-link');
  await expect(skipLink).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();

  // Tab until the sample button has focus, then press it.
  let reachedSample = false;
  for (let index = 0; index < 40; index += 1) {
    await page.keyboard.press('Tab');
    const text = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
    if (text.includes('Load sample project')) {
      reachedSample = true;
      break;
    }
  }
  expect(reachedSample).toBe(true);
  await page.keyboard.press('Enter');

  const reviewHeading = page.getByRole('heading', { name: 'Review and generate' });
  await expect(reviewHeading).toBeVisible();
  await expect(reviewHeading).toBeFocused();

  const generate = page.getByRole('button', { name: /Generate 3 documents|Merge anyway/ });
  await expect(generate).toBeEnabled();

  // Tab until the primary merge button has focus, then press it.
  let reachedGenerate = false;
  for (let index = 0; index < 60; index += 1) {
    await page.keyboard.press('Tab');
    const text = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
    if (/^(Generate 3 documents|Merge anyway)/.test(text)) {
      reachedGenerate = true;
      break;
    }
  }
  expect(reachedGenerate).toBe(true);
  await page.keyboard.press('Enter');

  const resultsHeading = page.getByRole('heading', { name: 'Your documents', level: 1 });
  await expect(resultsHeading).toBeVisible();
  await expect(resultsHeading).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: /Download all/ })).toBeFocused();
});
