import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';

// File › Make a Copy of a spreadsheet (docs/specs/029-sheets/files-and-print.md "Copies, sharing and publishing",
// D703): the Copy document dialog, its review choices named Copy comments and Include resolved comments; the copy
// opens in a new browser tab, a spreadsheet in the same file format with the same cells, its comment thread only
// when Copy comments is ticked.

const READY = '[data-spreadsheet-surface="ready"]';
const MARKER = '[data-sheet-comment-marker]';

test.use({ colorScheme: 'dark' });

async function select(page: Page, range: string) {
  const nameBox = page.getByRole('textbox', { name: 'Name box' });
  await nameBox.fill(range);
  await nameBox.press('Enter');
}

const formatPill = (page: Page) =>
  page
    .getByRole('img', { name: 'Excel format', exact: true })
    .or(page.getByRole('img', { name: 'OpenDocument format', exact: true }));

async function copyFrom(page: Page, comments: boolean): Promise<Page> {
  await (await officeMenuItem(page, ['File', 'Make a Copy'])).click();
  const dialog = page.getByRole('dialog', { name: 'Copy document' });
  await expect(dialog).toBeVisible();
  if (comments) await dialog.getByRole('checkbox', { name: 'Copy comments' }).check();
  const [copy] = await Promise.all([
    page.context().waitForEvent('page'),
    dialog.getByRole('button', { name: 'Make a copy' }).click(),
  ]);
  await expect(dialog).toHaveCount(0);
  await copy.setViewportSize({ width: 1440, height: 900 });
  await copy.waitForURL(/\/document\//);
  await expect(copy.locator(READY)).toBeVisible({ timeout: 30_000 });
  return copy;
}

test('Make a Copy opens a spreadsheet in the same format, its comments only when asked', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
  await select(page, 'B2');
  await page.keyboard.type('Revenue');
  await page.keyboard.press('Enter');

  // Converted to Excel, so the copy's format is the source's, not a new spreadsheet's.
  await (await officeMenuItem(page, ['File', 'Convert to Excel (.xlsx)'])).click();
  const convert = page.getByRole('dialog', { name: 'Convert to Excel?' });
  await convert.getByRole('button', { name: 'Convert' }).click();
  await expect(convert).toBeHidden();
  await expect(formatPill(page)).toHaveText('.XLSX');

  // A comment thread on B2.
  await select(page, 'B2');
  await (await officeMenuItem(page, ['Insert', 'Comment'])).click();
  const draft = page.getByRole('group', { name: 'New comment' });
  await expect(draft.getByRole('textbox', { name: 'Add a comment' })).toBeFocused();
  await page.keyboard.type('Is this the final figure?');
  await draft.getByRole('button', { name: 'Comment' }).click();
  await expect(page.locator(MARKER)).toHaveCount(1);
  await page.keyboard.press('Escape');
  const name = (await page.getByRole('textbox', { name: 'Rename' }).inputValue()).trim();

  // The dialog: the name selected, the folder, and the spreadsheet's review choices.
  await (await officeMenuItem(page, ['File', 'Make a Copy'])).click();
  const dialog = page.getByRole('dialog', { name: 'Copy document' });
  await expect(dialog.getByRole('textbox', { name: 'Name' })).toHaveValue(`Copy of ${name}`);
  await expect(dialog.locator('[data-office-copy-folder]')).toContainText('My Documents');
  await dialog.getByRole('checkbox', { name: 'Copy comments' }).check();
  await expect(dialog.getByRole('checkbox', { name: 'Include resolved comments' })).toBeVisible();
  await expect(dialog).not.toContainText('suggestion');
  await page.waitForTimeout(300);
  await page.screenshot({ path: test.info().outputPath('spreadsheet-copy-dialog.png') });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);

  // Without comments: the cells and the format come, the thread does not.
  const plain = await copyFrom(page, false);
  await expect(formatPill(plain)).toHaveText('.XLSX');
  await expect(plain.getByRole('textbox', { name: 'Rename' })).toHaveValue(`Copy of ${name}`);
  await expect(plain.getByRole('gridcell', { name: 'B2 Revenue' })).toHaveCount(1);
  await expect(plain.locator(MARKER)).toHaveCount(0);
  await plain.screenshot({ path: test.info().outputPath('spreadsheet-copy-without-comments.png') });
  await plain.close();

  // With comments: the thread comes on the same cell.
  const reviewed = await copyFrom(page, true);
  await expect(formatPill(reviewed)).toHaveText('.XLSX');
  await expect(reviewed.locator(MARKER)).toHaveCount(1);
  await expect(reviewed.getByRole('gridcell', { name: 'B2 Revenue, has comment' })).toHaveCount(1);
  await reviewed.screenshot({ path: test.info().outputPath('spreadsheet-copy-with-comments.png') });
  await reviewed.close();

  expectNoPageErrors(pageErrors);
});
