import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import JSZip from 'jszip';
import { fixture, uploadData, uploadTemplate } from './helpers';

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
  version: string;
};

type Report = {
  reportVersion: number;
  appVersion: string;
  generatedAt: string | null;
  summary: {
    documentCount: number;
    status: string;
    documentsWithIssues: number;
    unresolvedPlaceholders: string[];
    issueCounts: Record<string, number>;
    valuesChecked: number;
  };
  outputs: {
    fileName: string;
    issues: unknown[];
    trace: { row: number; column: string | null; placeholder: string }[];
  }[];
};

test('happy path: upload, merge four rows, download ZIP and report', async ({ page }) => {
  await page.goto('/');
  await uploadTemplate(page, 'templates/plain-letter.docx');
  await uploadData(page, 'data/clients.csv');

  const generate = page.getByRole('button', { name: 'Generate 4 documents' });
  await expect(generate).toBeEnabled();
  await generate.click();

  await expect(page.getByRole('heading', { name: 'Your documents', level: 1 })).toBeVisible();
  await expect(page.getByText('4 documents ready · no issues found')).toBeVisible();
  const valuesCheckedStat = page.locator('.stat', { hasText: 'Values checked' });
  await expect(valuesCheckedStat.locator('.stat-value')).toHaveText('20');
  // The default pattern uses {{Name}}, so files fall back to Document_N when there is no Name column.
  await expect(page.getByText('Document_1.docx')).toBeVisible();
  await expect(page.getByText('Document_4.docx')).toBeVisible();

  await page.getByRole('searchbox', { name: 'Search documents' }).fill('Okafor');
  await expect(page.getByText('1 of 4 documents match.')).toBeVisible();
  await expect(page.getByText('Document_3.docx')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(page.getByText('Document_1.docx')).toBeVisible();

  const [reportDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Report (.json)' }).click(),
  ]);
  expect(reportDownload.suggestedFilename()).toBe('merge-report.json');
  const reportPath = await reportDownload.path();
  expect(reportPath).not.toBeNull();
  const report = JSON.parse(readFileSync(reportPath as string, 'utf8')) as Report;
  expect(report.reportVersion).toBe(1);
  expect(report.appVersion).toBe(pkg.version);
  expect(typeof report.generatedAt).toBe('string');
  expect(report.summary.status).toBe('ok');
  expect(report.summary.documentCount).toBe(4);
  expect(report.summary.documentsWithIssues).toBe(0);
  expect(report.summary.unresolvedPlaceholders).toEqual([]);
  expect(report.summary.valuesChecked).toBe(20);
  expect(report.outputs[0]?.trace).toEqual([
    { row: 1, column: 'ClientName', placeholder: 'ClientName' },
    { row: 1, column: 'Matter', placeholder: 'Matter' },
    { row: 1, column: 'Reference', placeholder: 'Reference' },
    { row: 1, column: 'Date', placeholder: 'Date' },
    { row: 1, column: 'Amount', placeholder: 'Amount' },
  ]);
  expect(report.outputs.map((output) => output.fileName)).toEqual([
    'Document_1.docx',
    'Document_2.docx',
    'Document_3.docx',
    'Document_4.docx',
  ]);

  const [zipDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download all (.zip)' }).click(),
  ]);
  expect(zipDownload.suggestedFilename()).toBe('documents.zip');
  const zipPath = await zipDownload.path();
  expect(zipPath).not.toBeNull();
  const zip = await JSZip.loadAsync(readFileSync(zipPath as string));
  expect(Object.keys(zip.files).sort()).toEqual([
    'Document_1.docx',
    'Document_2.docx',
    'Document_3.docx',
    'Document_4.docx',
  ]);

  const firstDoc = zip.file('Document_1.docx');
  expect(firstDoc).not.toBeNull();
  const inner = await JSZip.loadAsync(await firstDoc!.async('uint8array'));
  const documentXml = await inner.file('word/document.xml')!.async('string');
  expect(documentXml).toContain('Dear Priya Shah,');
  expect(documentXml).toContain('Sale &amp; purchase of 12 Oak Lane, Flat 2');
  expect(documentXml).not.toContain('{{');
});

test('missing placeholder: warns, merges anyway, and reports the issues', async ({ page }) => {
  await page.goto('/');
  await uploadTemplate(page, 'templates/plain-letter.docx');
  await uploadData(page, 'data/missing-column.csv');

  const mergeAnyway = page.getByRole('button', { name: /Merge anyway/ });
  await expect(mergeAnyway).toBeEnabled();
  await expect(mergeAnyway).toContainText(/Merge anyway \(\d+ warnings?\)/);
  await mergeAnyway.click();

  await expect(page.getByRole('heading', { name: 'Your documents', level: 1 })).toBeVisible();
  await expect(page.getByText('2 documents ready · 2 with issues')).toBeVisible();
  await expect(page.getByText('2 to check')).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Report (.json)' }).click(),
  ]);
  const reportPath = await download.path();
  expect(reportPath).not.toBeNull();
  const report = JSON.parse(readFileSync(reportPath as string, 'utf8')) as Report;
  expect(report.summary.documentsWithIssues).toBe(2);
  expect(report.summary.unresolvedPlaceholders).toEqual(['Amount', 'Date', 'Reference']);
  expect(report.summary.issueCounts.UNRESOLVED_PLACEHOLDER).toBe(6);
  expect(report.outputs[0]?.issues.length).toBe(3);
});

test('template health check warns about tracked changes before merge', async ({ page }) => {
  await page.goto('/');
  await uploadTemplate(page, 'templates/tracked-changes.docx');
  await uploadData(page, 'data/clients.csv');

  await expect(page.getByText('Tracked changes in template')).toBeVisible();
  await expect(
    page.getByText('Inserted text is merged. Deleted text stays as it is and is not merged.', {
      exact: false,
    }),
  ).toBeVisible();
  const mergeAnyway = page.getByRole('button', { name: /Merge anyway/ });
  await expect(mergeAnyway).toBeEnabled();
});

test('cancel mid-merge stops the batch and keeps the review step', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await uploadTemplate(page, 'templates/plain-letter.docx');
  await uploadData(page, 'data/rows-2000.csv');

  const generate = page.getByRole('button', { name: 'Generate 2000 documents' });
  await expect(generate).toBeEnabled({ timeout: 20_000 });
  await generate.click();

  const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
  await expect(cancel).toBeVisible();
  await cancel.click();

  await expect(page.getByRole('alert')).toContainText(
    'The merge was cancelled. No files were made.',
  );
  await expect(page.getByRole('heading', { name: 'Your documents' })).toHaveCount(0);
  await expect(generate).toBeVisible();
});

test('quota error: a failed save shows a clear message and saves nothing', async ({ page }) => {
  await page.addInitScript(() => {
    IDBObjectStore.prototype.put = function put() {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    };
  });

  await page.goto('/');
  await page.locator('#docx').setInputFiles(fixture('templates/plain-letter.docx'));
  const save = page.getByRole('button', { name: 'Save template' });
  await expect(save).toBeEnabled();
  await save.click();

  const alert = page.locator('[role="alert"]').filter({ hasText: 'The browser has no room left' });
  await expect(alert).toBeVisible();
  await expect(alert).toContainText(
    'Delete saved templates or data files you no longer need, then save it again.',
  );
  await expect(save).toBeVisible();
  await expect(page.getByText('No templates yet')).toBeVisible();
});

test('reload persistence: saved template and data survive a reload', async ({ page }) => {
  await page.goto('/');
  await uploadTemplate(page, 'templates/plain-letter.docx');
  await uploadData(page, 'data/one-row.csv');

  const generate = page.getByRole('button', { name: 'Generate 1 document' });
  await expect(generate).toBeEnabled();
  await generate.click();
  await expect(page.getByRole('heading', { name: 'Your documents', level: 1 })).toBeVisible();

  await page.reload();
  const templateRow = page.locator('.row-pick', { hasText: 'plain-letter' });
  await expect(templateRow).toBeVisible();
  await templateRow.click();
  await page.getByRole('button', { name: 'Continue' }).click();

  const dataRow = page.locator('.row-pick', { hasText: /Data_\d+/ });
  await expect(dataRow).toBeVisible();
  await expect(dataRow).toContainText('1 row');
  await dataRow.click();
  await page.getByRole('button', { name: 'Continue' }).click();

  const generateAgain = page.getByRole('button', { name: 'Generate 1 document' });
  await expect(generateAgain).toBeEnabled();
  await generateAgain.click();
  await expect(page.getByRole('heading', { name: 'Your documents', level: 1 })).toBeVisible();
  await expect(page.getByText('1 document ready · no issues found')).toBeVisible();
});

test('keyboard generation respects a disconnected column and the current filename', async ({
  page,
}) => {
  await page.goto('/');
  await uploadTemplate(page, 'templates/plain-letter.docx');
  await uploadData(page, 'data/clients.csv');
  await page.locator('#file-pattern').fill('{{ClientName}}');
  await page.getByLabel('Column for ClientName', { exact: true }).selectOption('');
  await expect(page.getByRole('button', { name: /Merge anyway/ })).toBeEnabled();
  await page.keyboard.press('Control+Enter');
  await expect(page.getByRole('heading', { name: 'Your documents', level: 1 })).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download all (.zip)' }).click(),
  ]);
  const zip = await JSZip.loadAsync(readFileSync(await download.path()));
  expect(Object.keys(zip.files)).toHaveLength(4);
  const doc = await JSZip.loadAsync(await zip.file('Document_1.docx')!.async('uint8array'));
  const xml = await doc.file('word/document.xml')!.async('string');
  expect(xml).toContain('{{ClientName}}');
  expect(xml).not.toContain('Priya Shah');
});
