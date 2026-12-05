import type { Locator, Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { selectCell } from './sheet-cells';

// A spreadsheet's journey in every engine and on every device it works on (docs/specs/029-sheets/spreadsheet.md
// "Browsers and devices"): opened, typed in, a formula worked out, a cell made bold, undone and redone, downloaded
// and opened again from the file. Chromium runs it in `office` on every push; Firefox, Safari, a phone and a tablet
// in their own projects (E2E_ENGINES=1) before each quality gate.

const READY = '[data-spreadsheet-surface="ready"]';

/** A menu's item as the device shows it: on the menu bar, or under More where the bar is folded away. */
async function menuItem(page: Page, path: readonly string[]): Promise<Locator> {
  const bar = page.getByRole('menubar', { name: 'Menu bar' });
  if (await bar.isVisible())
    await bar.getByRole('menuitem', { name: path[0], exact: true }).click();
  else {
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('menuitem', { name: path[0], exact: true }).click();
  }
  for (const submenu of path.slice(1, -1))
    await page.getByRole('menuitem', { name: submenu, exact: true }).click();
  return page.getByRole('menuitem', { name: path[path.length - 1], exact: true });
}

async function typeInto(page: Page, cell: string, input: string) {
  await selectCell(page, cell);
  await page.keyboard.type(input);
  await page.keyboard.press('Enter');
}

const shown = (page: Page, text: string) =>
  page.locator('[data-sheet-text]').filter({ hasText: new RegExp(`^${text}$`) });

/** Whether the cell drawing `text` draws it bold (a computed weight of 700 or more), as people see it. */
const drawnBold = (page: Page, text: string) =>
  shown(page, text)
    .first()
    .evaluate((el) => Number(getComputedStyle(el).fontWeight) >= 700);

test('is opened, typed in, worked out, made bold, undone, downloaded and opened again', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();

  // Typed in, and a formula worked out.
  await typeInto(page, 'A1', 'Rent');
  await typeInto(page, 'B1', '1200');
  await typeInto(page, 'B2', '345');
  await typeInto(page, 'B3', '=SUM(B1:B2)');
  await expect(shown(page, '1545')).toHaveCount(1);

  // A cell made bold with the keyboard, undone and redone.
  await selectCell(page, 'A1');
  await page.keyboard.press('ControlOrMeta+b');
  await expect.poll(() => drawnBold(page, 'Rent')).toBe(true);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => drawnBold(page, 'Rent')).toBe(false);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(() => drawnBold(page, 'Rent')).toBe(true);

  // Downloaded as .ods, and that file opened again: its words, its sum and its bold come back.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    (await menuItem(page, ['File', 'Download', 'OpenDocument (.ods)'])).click(),
  ]);
  const file = test.info().outputPath('Journey.ods');
  await download.saveAs(file);
  const before = page.url();
  const open = await menuItem(page, ['File', 'Open']);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), open.click()]);
  await chooser.setFiles(file);
  await page.waitForURL((url) => url.href !== before);
  await expect(page.locator(READY)).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Journey', { timeout: 60_000 });
  await expect(shown(page, 'Rent')).toHaveCount(1);
  await expect(shown(page, '1545')).toHaveCount(1);
  await expect.poll(() => drawnBold(page, 'Rent')).toBe(true);
  expectNoPageErrors(pageErrors);
});
