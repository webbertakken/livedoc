import { expect, expectNoPageErrors, test } from '../fixtures';

// Hide the Menus in a spreadsheet (docs/specs/029-sheets/surface.md "Layout", D808): the chevron folds the title row
// and the menu bar away, kept across a reload; Ctrl+Shift+F in the grid brings them back, and every key still works.

const READY = '[data-spreadsheet-surface="ready"]';

test('Hide the Menus folds the menus away, kept, and Ctrl+Shift+F brings them back', async ({
  page,
  pageErrors,
}) => {
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
  const menuBar = page.getByRole('menubar', { name: 'Menu bar' });
  await expect(menuBar).toBeVisible();

  const chevron = page.getByRole('button', { name: 'Hide the Menus' });
  await chevron.click();
  await expect(menuBar).toBeHidden();
  await expect(chevron).toHaveAttribute('aria-pressed', 'true');

  await page.reload();
  await expect(page.locator(READY)).toBeVisible();
  await expect(menuBar).toBeHidden();
  await page.screenshot({ path: test.info().outputPath('spreadsheet-compact.png') });

  // The grid's keys still work while the menus are hidden.
  await page.getByRole('textbox', { name: 'Name box' }).fill('B2');
  await page.getByRole('textbox', { name: 'Name box' }).press('Enter');
  await page.keyboard.type('7');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('gridcell', { name: /^B2 7$/ })).toHaveCount(1);

  await page.keyboard.press('Control+Shift+F');
  await expect(menuBar).toBeVisible();
  expectNoPageErrors(pageErrors);
});
