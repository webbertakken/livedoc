import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';

// The formula bar and the selection's summary (plan 0020 Phase 8 box 2; docs/specs/029-sheets/surface.md "Formula
// bar", "Sheet bar", D129 to D132, D813): the sheet bar sums a selection and lists every kind with its value, a pick
// kept; text alone counts; the name box's arrow lists the sheet's names and a pick selects one; Shift+F1 hides the
// help card and F1 makes it compact.

const READY = '[data-spreadsheet-surface="ready"]';

async function select(page: Page, ref: string) {
  const nameBox = page.getByRole('textbox', { name: 'Name box' });
  await nameBox.fill(ref);
  await nameBox.press('Enter');
}

async function typeInto(page: Page, cell: string, input: string) {
  await select(page, cell);
  await page.keyboard.type(input);
  await page.keyboard.press('Enter');
}

test('the sheet bar sums a selection, and the formula bar names and helps', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();

  await typeInto(page, 'A1', '1200');
  await typeInto(page, 'A2', '34');
  await typeInto(page, 'A3', 'note');

  // One cell: no summary. Three: the sum of the numbers, written as the active cell writes a number (automatic).
  const summary = page.locator('[data-sheet-summary]');
  await select(page, 'A1');
  await expect(summary).toBeEmpty();
  await select(page, 'A1:A3');
  const button = summary.getByRole('button', { name: /^Selection Summary/ });
  await expect(button).toContainText('Sum: 1234');
  await button.click();
  await expect(page.getByRole('menuitemradio')).toHaveText([
    'Sum: 1234',
    'Average: 617',
    'Min: 34',
    'Max: 1200',
    'Count: 3',
    'Count Numbers: 2',
  ]);
  await page.screenshot({
    path: test.info().outputPath('summary-menu.png'),
    animations: 'disabled',
  });
  await page.getByRole('menuitemradio', { name: 'Count Numbers: 2' }).click();
  await expect(button).toContainText('Count Numbers: 2');

  // Text alone: Count, whatever the pick (D132).
  await typeInto(page, 'B1', 'a');
  await typeInto(page, 'B2', 'b');
  await select(page, 'B1:B2');
  await expect(button).toContainText('Count: 2');

  // A name given in the name box is listed under its arrow; a pick selects its range (D129).
  await select(page, 'A1:A2');
  const nameBox = page.getByRole('textbox', { name: 'Name box' });
  await nameBox.fill('Amounts');
  await nameBox.press('Enter');
  await select(page, 'D9');
  await page.getByRole('button', { name: 'Named Ranges' }).click();
  const amounts = page.getByRole('menuitem', { name: /Amounts/ });
  await expect(amounts).toContainText('A1:A2');
  await page.screenshot({
    path: test.info().outputPath('named-ranges.png'),
    animations: 'disabled',
  });
  await amounts.click();
  await expect(nameBox).toHaveValue('Amounts');

  // Shift+F1 hides the function help card while a formula is typed, and shows it again (D131); F1 makes it compact,
  // its syntax alone, and the chevron full again (D813).
  await select(page, 'C1');
  await page.keyboard.type('=SUM(');
  const card = page.getByRole('note');
  await expect(card).toContainText('SUM(');
  await page.keyboard.press('Shift+F1');
  await expect(card).toHaveCount(0);
  await page.keyboard.press('Shift+F1');
  await expect(card).toBeVisible();
  await expect(card).toContainText('Adds numbers');
  await page.keyboard.press('F1');
  await expect(card).not.toContainText('Adds numbers');
  await expect(card).toContainText('SUM(');
  await card.getByRole('button', { name: 'Full help' }).click();
  await expect(card).toContainText('Adds numbers');
  await page.keyboard.type('1');
  await expect(page.getByRole('textbox', { name: 'Edit cell C1' })).toHaveValue('=SUM(1');
  await page.keyboard.press('Escape');
  expectNoPageErrors(pageErrors);
});

// grid-and-editing.md "Formulas" (D140, D141): Ctrl+Shift+Enter wraps a formula in ARRAYFORMULA, Ctrl+` shows the
// formulas in their cells and ticks View › Show › Formulas, and F4 outside an edit redoes.
test('array entry, shown formulas and F4 redo', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
  const bar = page.getByRole('textbox', { name: 'Formula bar' }).first();
  // The cells as drawn, never the formula bar's text.
  const grid = page.locator('[data-sheet-grid]');

  await typeInto(page, 'A1', '1');
  await typeInto(page, 'A2', '2');
  await select(page, 'B1');
  await page.keyboard.type('=A1:A2*10');
  await page.keyboard.press('Control+Shift+Enter');
  await expect(bar).toHaveValue('=ARRAYFORMULA(A1:A2*10)');
  await page.keyboard.press('Enter');
  await select(page, 'B2');
  await expect(grid.getByText('20', { exact: true }).first()).toBeVisible();

  // Ctrl+`: the formula in its cell, the values elsewhere as before; View › Show › Formulas ticked.
  await page.keyboard.press('Control+Backquote');
  await expect(grid.getByText('=ARRAYFORMULA(A1:A2*10)', { exact: true }).first()).toBeVisible();
  await page.getByRole('menubar').getByRole('menuitem', { name: 'View' }).click();
  await page.getByRole('menuitem', { name: /^Show/ }).click();
  await expect(page.getByRole('menuitemcheckbox', { name: /^Formulas/ })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.screenshot({
    path: test.info().outputPath('show-formulas.png'),
    animations: 'disabled',
  });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+Backquote');
  await expect(grid.getByText('=ARRAYFORMULA(A1:A2*10)', { exact: true })).toHaveCount(0);

  // F4 outside an edit puts back what Ctrl+Z took.
  await typeInto(page, 'C1', 'kept');
  await page.keyboard.press('Control+z');
  await select(page, 'C1');
  await expect(bar).toHaveValue('');
  await page.keyboard.press('F4');
  await expect(bar).toHaveValue('kept');
  expectNoPageErrors(pageErrors);
});

// View › Show › Formula Bar (surface.md "Formula bar", D801): hidden and kept hidden in the browser, a cell still
// edited in place, F6 never lands in the hidden bar; shown again from the same item.
test('View › Show › Formula Bar hides the bar, kept across a reload, and shows it again', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
  const bar = page.getByRole('textbox', { name: 'Formula bar' });
  const item = async () => page.getByRole('menuitemcheckbox', { name: 'Formula Bar', exact: true });
  const openShow = async () => {
    await page
      .getByRole('menubar', { name: 'Menu bar' })
      .getByRole('menuitem', { name: 'View' })
      .click();
    await page.getByRole('menuitem', { name: 'Show', exact: true }).click();
  };
  await openShow();
  await expect(await item()).toHaveAttribute('aria-checked', 'true');
  await (await item()).click();
  await expect(bar).toBeHidden();

  await page.reload();
  await expect(page.locator(READY)).toBeVisible();
  await expect(bar).toBeHidden();
  const grid = page.getByRole('grid');
  await grid.focus();
  await page.keyboard.type('Here');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('gridcell', { name: 'A1 Here' })).toHaveCount(1);
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('F6');
    expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).not.toBe(
      'Formula bar',
    );
  }
  await page.screenshot({ path: test.info().outputPath('formula-bar-hidden.png') });

  await openShow();
  await expect(await item()).toHaveAttribute('aria-checked', 'false');
  await (await item()).click();
  await expect(bar).toBeVisible();
  expectNoPageErrors(pageErrors);
});

// grid-and-editing.md "Formulas" (D814): F2 or Ctrl+E switches range selection in a formula's edit; surface.md
// "Formula bar" (D815): Ctrl+Down and Ctrl+Up in the bar's input step its height a line.
test('range selection by F2 and Ctrl+E, and the bar resized by its keys', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();

  // An edit begun by Enter leaves the arrows to the caret until F2.
  await select(page, 'B2');
  await page.keyboard.press('Enter');
  const cell = page.getByRole('textbox', { name: 'Edit cell B2' });
  await page.keyboard.type('=SUM(');
  await page.keyboard.press('ArrowDown');
  await expect(cell).toHaveValue('=SUM(');
  await page.keyboard.press('F2');
  await page.keyboard.press('ArrowDown');
  await expect(cell).toHaveValue('=SUM(B3');
  await page.keyboard.press('Control+e');
  await page.keyboard.press('ArrowDown');
  await expect(cell).toHaveValue('=SUM(B3');
  await page.keyboard.press('Escape');

  const bar = page.getByRole('textbox', { name: 'Formula bar' });
  const handle = page.getByRole('separator', { name: 'Formula bar height' });
  await bar.click();
  await expect(handle).toHaveAttribute('aria-valuenow', '1');
  await page.keyboard.press('Control+ArrowDown');
  await page.keyboard.press('Control+ArrowDown');
  await expect(handle).toHaveAttribute('aria-valuenow', '3');
  await page.keyboard.press('Control+ArrowUp');
  await expect(handle).toHaveAttribute('aria-valuenow', '2');
  await page.keyboard.press('Escape');
  expectNoPageErrors(pageErrors);
});

// grid-and-editing.md "Formulas" (D816): while a formula is typed a preview above the cell shows what it gives; F9
// hides it and shows it again.
test('the formula result preview, and F9', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();

  await typeInto(page, 'A1', '20');
  await select(page, 'B3');
  await page.keyboard.type('=SUM(A1,22');
  const preview = page.getByLabel('Result preview');
  await expect(preview).toHaveText('42');
  await page.screenshot({
    path: test.info().outputPath('result-preview.png'),
    animations: 'disabled',
  });
  await page.keyboard.press('F9');
  await expect(preview).toHaveCount(0);
  await page.keyboard.press('F9');
  await expect(preview).toHaveText('42');
  await page.keyboard.press('Escape');
  await expect(preview).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});
