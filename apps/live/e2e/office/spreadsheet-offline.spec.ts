import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { selectCell } from './sheet-cells';

// Offline and back (docs/specs/029-sheets/spreadsheet.md "Browsers and devices"; sheet-store.md "Leaving the page",
// Save status): cells typed with no connection show at once and the title row says Offline; once the connection is
// back they are sent in order, it says All changes saved, and the server holds them.

const READY = '[data-spreadsheet-surface="ready"]';

const shown = (page: Page, text: string) =>
  page.locator('[data-sheet-text]').filter({ hasText: new RegExp(`^${text}$`) });

async function typeInto(page: Page, cell: string, input: string) {
  await selectCell(page, cell);
  await page.keyboard.type(input);
  await page.keyboard.press('Enter');
}

test('cells typed offline show at once and are saved once the connection is back', async ({
  page,
  context,
  pageErrors,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
  await typeInto(page, 'A1', 'Before');
  await expect(page.getByRole('button', { name: 'All changes saved' })).toBeVisible();

  await context.setOffline(true);
  await typeInto(page, 'A2', 'Groceries');
  await typeInto(page, 'B2', '42');
  await expect(shown(page, 'Groceries')).toHaveCount(1);
  await expect(shown(page, '42')).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^Offline: changes are kept/ })).toBeVisible({
    timeout: 30_000,
  });
  await page.screenshot({ path: testInfo.outputPath('offline.png'), animations: 'disabled' });

  await context.setOffline(false);
  await expect(page.getByRole('button', { name: 'All changes saved' })).toBeVisible({
    timeout: 60_000,
  });

  // Held by the server, not only shown from this browser's copy.
  await page.evaluate(() => indexedDB.deleteDatabase('livedoc-sheet-writes'));
  await page.reload();
  await expect(page.locator(READY)).toBeVisible();
  for (const text of ['Before', 'Groceries', '42']) await expect(shown(page, text)).toHaveCount(1);
  expectNoPageErrors(pageErrors);
});
