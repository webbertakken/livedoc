import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';

// Insert › Function and the toolbar's Functions (docs/specs/029-sheets/inserted-objects.md "Functions", D806): a
// function from a category starts in the active cell's edit, Σ's SUM over a column starts below it with the range, and
// Enter saves each as typing does.

const READY = '[data-spreadsheet-surface="ready"]';

async function select(page: Page, range: string) {
  const nameBox = page.getByRole('textbox', { name: 'Name box' });
  await nameBox.fill(range);
  await nameBox.press('Enter');
}

test('Insert › Function and Σ start a function, saved by Enter', async ({ page, pageErrors }) => {
  // Wide enough for Σ to stand on the toolbar rather than fold into More.
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
  await select(page, 'A1');
  for (const n of ['2', '3', '5']) {
    await page.keyboard.type(n);
    await page.keyboard.press('Enter');
  }

  // A category's function, from the menu bar, into the active cell.
  await select(page, 'C1');
  await (await officeMenuItem(page, ['Insert', 'Function', 'Math', 'ABS'])).click();
  const c1 = page.getByRole('textbox', { name: 'Edit cell C1' });
  await expect(c1).toBeFocused();
  await expect(c1).toHaveValue('=ABS(');
  await page.keyboard.type('-4)');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('gridcell', { name: /^C1 4$/ })).toHaveCount(1);

  // Σ's SUM over a column: below it, with the range.
  await select(page, 'A1:A3');
  await page.locator('[data-office-control="functions"]').click();
  await page.screenshot({ path: test.info().outputPath('spreadsheet-functions.png') });
  await page.getByRole('menuitem', { name: 'SUM', exact: true }).click();
  const a4 = page.getByRole('textbox', { name: 'Edit cell A4' });
  await expect(a4).toHaveValue('=SUM(A1:A3)');
  await a4.press('Enter');
  await expect(page.getByRole('gridcell', { name: /^A4 10$/ })).toHaveCount(1);
  expectNoPageErrors(pageErrors);
});
