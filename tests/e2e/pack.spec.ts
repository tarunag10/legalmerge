import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import JSZip from 'jszip';
import { fixture } from './helpers';

const PLACEHOLDERS = ['ClientName', 'Matter', 'Reference', 'Date', 'Amount'];

test('export a saved template as a pack ZIP with pack.json and README.md', async ({ page }) => {
  await page.goto('/');
  await page.locator('#docx').setInputFiles(fixture('templates/plain-letter.docx'));
  await page.getByRole('button', { name: 'Save template' }).click();

  const row = page.locator('.list-row', { hasText: 'plain-letter' });
  await row.hover();
  await row.getByRole('button', { name: 'Export pack' }).click();
  await expect(page.getByRole('heading', { name: 'Export template pack' })).toBeVisible();

  await page.getByLabel('Author').fill('Ada Example');
  await page.getByLabel('Tests run').fill('Merged 4 rows with no issues');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download pack' }).click(),
  ]);

  expect(download.suggestedFilename()).toBe('plain-letter-pack.zip');
  const zip = await JSZip.loadAsync(readFileSync(await download.path()));
  expect(Object.keys(zip.files).sort()).toEqual(['README.md', 'pack.json', 'template.docx']);

  const manifest = JSON.parse(await zip.file('pack.json')!.async('string')) as Record<
    string,
    unknown
  >;
  expect(manifest).toMatchObject({
    packVersion: 1,
    name: 'plain-letter',
    version: '1.0.0',
    licence: 'All rights reserved',
    author: 'Ada Example',
    testsRun: 'Merged 4 rows with no issues',
    placeholders: PLACEHOLDERS,
  });
  const readme = await zip.file('README.md')!.async('string');
  expect(readme).toContain('# plain-letter');
  expect(readme).toContain('- {{ClientName}}');
});

test('import a pack: shows a preview before save and saves only the template', async ({ page }) => {
  const template = readFileSync(fixture('templates/plain-letter.docx'));
  const zip = new JSZip();
  zip.file(
    'pack.json',
    JSON.stringify({
      packVersion: 1,
      name: 'Shared letter',
      version: '2.0.0',
      licence: 'CC-BY-4.0',
      author: 'Ada Example',
      placeholders: PLACEHOLDERS,
      testsRun: 'Checked with 4 rows.',
    }),
  );
  zip.file('template.docx', template);
  zip.file(
    'sample.csv',
    'ClientName,Matter,Reference,Date,Amount\nAda,Lease,AD-1,1 May 2026,100\nBo,Sale,BO-2,2 May 2026,200\n',
  );
  zip.file('README.md', '# Shared letter\n\nRead this first.\n');
  const bytes = await zip.generateAsync({ type: 'uint8array' });

  await page.goto('/');
  await page.locator('#pack').setInputFiles({
    name: 'shared-letter-pack.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(bytes),
  });

  const dialog = page.getByRole('dialog', { name: 'Review template pack' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Shared letter');
  await expect(dialog).toContainText('Version 2.0.0');
  await expect(dialog).toContainText('Licence: CC-BY-4.0');
  await expect(dialog).toContainText('Author: Ada Example');
  await expect(dialog).toContainText('Tests run: Checked with 4 rows.');
  await expect(dialog).toContainText('sample.csv: 2 rows · 5 columns');
  await expect(dialog).toContainText('Read this first.');
  await expect(dialog).toContainText('{{ClientName}}');
  // The preview comes first: nothing is in the saved list until Save template.
  await expect(page.locator('.list-row')).toHaveCount(0);

  await dialog.getByRole('button', { name: 'Save template' }).click();
  await expect(dialog).toHaveCount(0);

  const saved = page.locator('.row-pick', { hasText: 'Shared letter' });
  await expect(saved).toBeVisible();
  await expect(page.locator('.list-row', { hasText: 'Shared letter' })).toContainText(
    '5 placeholders',
  );
  await saved.click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Add your data' })).toBeVisible();
});

test('import rejects a pack whose placeholder list does not match the template', async ({
  page,
}) => {
  const zip = new JSZip();
  zip.file(
    'pack.json',
    JSON.stringify({
      packVersion: 1,
      name: 'Bad pack',
      version: '1.0.0',
      licence: 'All rights reserved',
      author: 'Ada Example',
      placeholders: ['ClientName'],
      testsRun: 'None',
    }),
  );
  zip.file('template.docx', readFileSync(fixture('templates/plain-letter.docx')));
  const bytes = await zip.generateAsync({ type: 'uint8array' });

  await page.goto('/');
  await page.locator('#pack').setInputFiles({
    name: 'bad-pack.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(bytes),
  });

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText(
    'The pack.json placeholders do not match template.docx.',
  );
  await expect(page.locator('.list-row')).toHaveCount(0);
});
