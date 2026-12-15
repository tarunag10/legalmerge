import { expect, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

export const FIXTURES = fileURLToPath(new URL('../../fixtures/', import.meta.url));

export function fixture(path: string): string {
  return `${FIXTURES}${path}`;
}

/** Upload a template fixture, save it, pick it, and go to step 2. */
export async function uploadTemplate(page: Page, template: string): Promise<void> {
  const name = (template.split('/').pop() ?? template).replace(/\.docx$/i, '');
  await page.locator('#docx').setInputFiles(fixture(template));
  const save = page.getByRole('button', { name: 'Save template' });
  await expect(save).toBeEnabled();
  await save.click();
  await page.locator('.row-pick', { hasText: name }).first().click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Add your data' })).toBeVisible();
}

/** Upload a data fixture, save it, pick it, and go to step 3. */
export async function uploadData(page: Page, data: string): Promise<void> {
  await page.locator('#csv').setInputFiles(fixture(data));
  const save = page.getByRole('button', { name: 'Save data' });
  await expect(save).toBeVisible();
  await save.click();
  const row = page.locator('.row-pick', { hasText: /Data_\d+/ }).first();
  await expect(row).toBeVisible();
  await row.click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Review and generate' })).toBeVisible();
}

/** Use the bundled sample project button on a fresh page. */
export async function loadSampleProject(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Load sample project' }).click();
  await expect(page.getByRole('heading', { name: 'Review and generate' })).toBeVisible();
}
