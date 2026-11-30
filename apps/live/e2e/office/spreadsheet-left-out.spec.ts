import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';

// Left-out functions (plan 0020 Phase 12; docs/specs/029-sheets/formulas.md "Left-out functions", D578): a file's
// GOOGLEFINANCE opens showing the price the file cached, read by the cell doubling it and said in the import report;
// typed again, it is #NAME? naming the function.

const READY = '[data-spreadsheet-surface="ready"]';
const FODS = fileURLToPath(
  new URL('../../../../packages/sheets/src/testing/left-out.fods', import.meta.url),
);

const shown = (page: Page, text: string) =>
  page.locator('[data-sheet-text]').filter({ hasText: new RegExp(`^${text}$`) });

async function select(page: Page, cell: string) {
  const nameBox = page.getByRole('textbox', { name: 'Name box' });
  await nameBox.fill(cell);
  await nameBox.press('Enter');
}

test('a file’s left-out function shows its cached value until typed again', async ({
  page,
  pageErrors,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
  const from = page.url();

  const file = join(mkdtempSync(join(tmpdir(), 'left-out-')), 'Prices.fods');
  copyFileSync(FODS, file);
  const open = await officeMenuItem(page, ['File', 'Open']);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), open.click()]);
  await chooser.setFiles(file);
  await page.waitForURL((url) => url.href !== from);
  await expect(page.locator(READY)).toBeVisible();

  const report = page.getByRole('dialog', { name: 'Opened “Prices”' });
  await expect(report.getByRole('listitem')).toHaveText([
    '1 formula uses a function LiveDoc leaves out and keeps the value the file last showed: GOOGLEFINANCE',
  ]);
  await page.screenshot({
    path: testInfo.outputPath('left-out-report.png'),
    animations: 'disabled',
  });
  await report.getByRole('button', { name: 'OK' }).click();

  await expect(shown(page, '123.45')).toHaveCount(1);
  await expect(shown(page, '246.9')).toHaveCount(1);
  await select(page, 'A1');
  const bar = page.getByRole('textbox', { name: 'Formula bar' }).first();
  await expect(bar).toHaveValue('=GOOGLEFINANCE("GOOG")');
  await page.screenshot({ path: testInfo.outputPath('left-out-cell.png'), animations: 'disabled' });

  // Kept after a reload: the cached value is stored with the formula.
  await page.reload();
  await expect(page.locator(READY)).toBeVisible();
  await expect(shown(page, '123.45')).toHaveCount(1);

  await select(page, 'A1');
  await page.keyboard.type('=GOOGLEFINANCE("GOOG")');
  await page.keyboard.press('Enter');
  await expect(shown(page, '#NAME\\?')).toHaveCount(2);
  expectNoPageErrors(pageErrors);
});
