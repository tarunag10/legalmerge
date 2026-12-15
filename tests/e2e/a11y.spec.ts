import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import { loadSampleProject } from './helpers';

const require = createRequire(import.meta.url);
const AXE_SOURCE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

type AxeViolation = {
  id: string;
  impact?: string | null;
  help: string;
  nodes: { target: unknown[] }[];
};

async function axeViolations(page: Page): Promise<AxeViolation[]> {
  // The production CSP blocks injected script tags. Runtime.evaluate is not a
  // page script, so the page keeps its real security headers.
  const expression = `(async () => {
    ${AXE_SOURCE}
    const result = await window.axe.run(document, ${JSON.stringify({
      runOnly: { type: 'tag', values: AXE_TAGS },
    })});
    return result.violations;
  })()`;
  return (await page.evaluate(expression)) as AxeViolation[];
}

async function expectNoViolations(page: Page, label: string): Promise<void> {
  const violations = await axeViolations(page);
  const summary = violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    help: violation.help,
    targets: violation.nodes.map((node) => node.target.join(' ')),
  }));
  expect(summary, `axe violations on ${label}`).toEqual([]);
}

test('home page has no axe violations', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Pick a template' })).toBeVisible();
  await expectNoViolations(page, 'home');
});

test('home page in dark mode has no axe violations', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  await expectNoViolations(page, 'home dark');
});

test('guide page has no axe violations', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Guide', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expectNoViolations(page, 'guide');
});

test('privacy page has no axe violations', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Privacy', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expectNoViolations(page, 'privacy');
});

test('results step has no axe violations', async ({ page }) => {
  await page.goto('/');
  await loadSampleProject(page);
  const generate = page.getByRole('button', { name: /Generate 3 documents|Merge anyway/ });
  await expect(generate).toBeEnabled();
  await generate.click();
  await expect(page.getByRole('heading', { name: 'Your documents', level: 1 })).toBeVisible();
  await expectNoViolations(page, 'results');
});
