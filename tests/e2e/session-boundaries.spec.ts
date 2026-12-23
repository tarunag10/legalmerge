import { expect, test } from '@playwright/test';
import { fixture } from './helpers';

test('session mode honours deletion of an existing saved template and undo', async ({ page }) => {
  await page.goto('/');
  await page.locator('#docx').setInputFiles(fixture('templates/plain-letter.docx'));
  await page.getByRole('button', { name: 'Save template' }).click();
  const saved = page.locator('.row-pick', { hasText: 'plain-letter' });
  await expect(saved).toBeVisible();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('switch', { name: 'Session only' }).click();
  await page.getByRole('button', { name: 'Close settings' }).click();

  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('#edit-name').fill('Temporary name');
  await page.getByRole('button', { name: 'Save changes' }).click();
  const temporary = page.locator('.row-pick', { hasText: 'Temporary name' });
  await expect(temporary).toBeVisible();
  const remove = async () => {
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.locator('.row-pick')).toHaveCount(0);
  };
  await remove();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(temporary).toBeVisible();
  await page.reload();
  await expect(saved).toBeVisible();
  await remove();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Load sample project' })).toBeVisible();
  await expect(saved).toHaveCount(0);
});
