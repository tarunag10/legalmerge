import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { loadSampleProject } from './helpers';

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
  version: string;
};

test('footer shows the app version and settings links to a prefilled issue form', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('footer')).toContainText(`v${pkg.version}`);

  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog');
  const issue = dialog.getByRole('link', { name: 'Report a problem' });
  await expect(issue).toBeVisible();
  const href = await issue.getAttribute('href');
  expect(href).toBeTruthy();
  const url = new URL(href as string);
  expect(`${url.origin}${url.pathname}`).toBe('https://github.com/tarunag10/legalmerge/issues/new');
  expect(url.searchParams.get('title')).toBe('[Bug] ');
  const body = url.searchParams.get('body') ?? '';
  expect(body).toContain('### What happened');
  expect(body).toContain('### Steps to reproduce');
  expect(body).toContain(`App version: ${pkg.version}`);
  expect(body).toContain('Do not paste the contents of your template or data file.');
});

test('diagnostics download holds the version, events and no file content', async ({ page }) => {
  await page.goto('/');
  await loadSampleProject(page);
  const generate = page.getByRole('button', { name: 'Generate 3 documents' });
  await expect(generate).toBeEnabled();
  await generate.click();
  await expect(page.getByRole('heading', { name: 'Your documents', level: 1 })).toBeVisible();

  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Download diagnostics' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('legalmerge-diagnostics.txt');
  const path = await download.path();
  expect(path).not.toBeNull();
  const text = readFileSync(path as string, 'utf8');
  expect(text).toContain('LegalMerge diagnostics');
  expect(text).toContain(`Version: ${pkg.version}`);
  expect(text).toContain('Browser: ');
  expect(text).toContain('Recent events:');
  expect(text).toContain('merge:finished documents=3 issues=0');
  expect(text).toContain('no file content');
  expect(text).not.toContain('Priya Shah');
  expect(text).not.toContain('Sample letter');
  expect(text).not.toContain('Sample clients');
  expect(text).not.toContain('{{');
});

test('guide shows the version, known limits and compatibility tables', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Guide', exact: true }).click();
  await expect(page.locator('footer')).toContainText(`v${pkg.version}`);
  await expect(page.getByRole('heading', { name: 'Known limits' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What works' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Word templates' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Data files' })).toBeVisible();
  await expect(page.locator('.toc-link', { hasText: 'Compatibility' })).toBeVisible();
});
