import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';

// File › Import's six ways (plan 0020 Phase 13; docs/specs/029-sheets/files-and-print.md "Import", D589-D593): a CSV
// appended under the last filled row with its formula shifted and undone in one step, the same file as a new sheet
// after the open one, and an Excel file in place of every sheet, the spreadsheet taking its format until Undo.

const READY = '[data-spreadsheet-surface="ready"]';

async function goTo(page: Page, cell: string) {
  const nameBox = page.getByRole('textbox', { name: 'Name box' });
  await nameBox.fill(cell);
  await nameBox.press('Enter');
}

async function inputOf(page: Page, cell: string): Promise<string> {
  await goTo(page, cell);
  return page.getByRole('textbox', { name: 'Formula bar' }).first().inputValue();
}

async function type(page: Page, cell: string, text: string) {
  await goTo(page, cell);
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
}

async function newSpreadsheet(page: Page) {
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
}

async function importFile(page: Page, path: string, location: string, shot?: string) {
  await (await officeMenuItem(page, ['File', 'Import'])).click();
  const dialog = page.getByRole('dialog', { name: 'Import File' });
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    dialog.getByRole('button', { name: /Drag a file here, or browse/ }).click(),
  ]);
  await chooser.setFiles(path);
  await dialog.getByRole('radio', { name: location }).check();
  if (shot) await page.screenshot({ path: test.info().outputPath(shot) });
  await dialog.getByRole('button', { name: 'Import Data' }).click();
  await expect(dialog).toBeHidden();
}

test('a CSV appends under the last row and joins as a new sheet, each one undo step', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await newSpreadsheet(page);
  await type(page, 'A1', 'Item');
  const dir = mkdtempSync(join(tmpdir(), 'livedoc-import-'));
  const csv = join(dir, 'Rows.csv');
  writeFileSync(csv, 'tea,2\r\ncake,=B1*2\r\n');

  await importFile(page, csv, 'Append to Current Sheet', 'import-dialog.png');
  expect(await inputOf(page, 'A2')).toBe('tea');
  expect(await inputOf(page, 'B3')).toBe('=B2*2');
  await page.screenshot({ path: test.info().outputPath('import-appended.png') });
  await page.keyboard.press('ControlOrMeta+z');
  expect(await inputOf(page, 'A2')).toBe('');
  expect(await inputOf(page, 'A1')).toBe('Item');

  await importFile(page, csv, 'Insert New Sheet(s)');
  await expect(page.getByRole('tab', { name: 'Rows', selected: true })).toBeVisible();
  const grid = page.locator(READY).getByRole('grid');
  await expect(grid.locator('[data-sheet-cells]')).toContainText('cake');
  await page.screenshot({ path: test.info().outputPath('import-new-sheet.png') });
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByRole('tab', { name: 'Rows' })).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});

test('an Excel file replaces every sheet and the format, and Undo puts both back', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await newSpreadsheet(page);
  await type(page, 'A1', 'from Excel');
  await (await officeMenuItem(page, ['File', 'Download', 'Microsoft Excel (.xlsx)'])).click();
  const ask = page.getByRole('dialog', { name: 'Download as Excel?' });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    ask.getByRole('button', { name: 'Download' }).click(),
  ]);
  const xlsx = join(mkdtempSync(join(tmpdir(), 'livedoc-import-')), 'Budget.xlsx');
  await download.saveAs(xlsx);
  await type(page, 'A1', 'still here');

  const pill = page
    .getByRole('img', { name: 'Excel format', exact: true })
    .or(page.getByRole('img', { name: 'OpenDocument format', exact: true }));
  await expect(pill).toHaveText('.ODS');
  await importFile(page, xlsx, 'Replace Spreadsheet');
  await expect(pill).toHaveText('.XLSX');
  await expect(page.getByRole('tab', { name: 'Sheet1', selected: true })).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(1);
  expect(await inputOf(page, 'A1')).toBe('from Excel');
  await page.screenshot({ path: test.info().outputPath('import-replaced.png') });

  await page.keyboard.press('ControlOrMeta+z');
  await expect(pill).toHaveText('.ODS');
  await expect(page.getByRole('tab', { name: 'Sheet1', selected: true })).toBeVisible();
  await expect.poll(() => inputOf(page, 'A1')).toBe('still here');
  await page.screenshot({ path: test.info().outputPath('import-replaced-undone.png') });
  expectNoPageErrors(pageErrors);
});
