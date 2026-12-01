import { expect, test } from './fixtures';

// Plan's state is a part loaded on demand (docs/specs/006-document/kinds-outside-the-canvas.md "The Plan part"): a
// document without Plan never loads it; the first Plan tab added loads it and mounts it beside the core.

const SURFACE_READY = '[data-text-document-surface="ready"]';

test('a document loads the Plan part only once it has a Plan tab', async ({ page }) => {
  // The trace lines of a production build, for the Plan part only (lib/debug-log.ts).
  await page.addInitScript(() => localStorage.setItem('livedoc:debug', 'plan-part'));
  const lines: string[] = [];
  page.on('console', (message) => {
    if (message.text().startsWith('[plan-part]')) lines.push(message.text());
  });

  await page.goto('/new?kind=text-document');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(SURFACE_READY)).toBeVisible();
  await page.locator(`${SURFACE_READY} [role="textbox"]`).click();
  await page.keyboard.type('No Plan here');
  await expect(page.getByText('No Plan here')).toBeVisible();
  expect(lines).toEqual([]);

  await page.locator('[data-document-group]').getByRole('button', { name: 'Add tab' }).click();
  await page.locator('[data-add-tab-row="board"]').click();

  await expect.poll(() => lines.some((line) => line.startsWith('[plan-part] mounted'))).toBe(true);
  expect(lines.find((line) => line.startsWith('[plan-part] loaded'))).toMatch(/why=plan-tab$/);
});
