import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';

// A spreadsheet's File and Help as every kind's (docs/specs/029-sheets/surface.md "Menu bar", files-and-print.md
// "Copies, sharing and publishing"; office-shell.md "Help's pages"): Help's pages open in a new browser tab, leaving
// the spreadsheet as it was; File › Details says its facts, read only; File › Move to Trash asks nothing, goes to the Explorer, which says the spreadsheet was
// deleted with an Undo that brings it back.

const READY = '[data-spreadsheet-surface="ready"]';

test.use({ colorScheme: 'dark' });

// Help names both the menu and its first item: an item is pressed by its id, in the open menu.
const openHelpItem = async (page: Page, item: string) => {
  await page
    .getByRole('menubar', { name: 'Menu bar' })
    .getByRole('menuitem', { name: 'Help' })
    .click();
  await page.locator(`[data-office-item="${item}"]`).click();
};

test('Help’s pages open in a new tab, Details says the facts, and Move to Trash bins it with an Undo', async ({
  page,
  context,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();

  for (const [item, path] of [
    // Help › Help opens the spreadsheet's guides (docs/specs/018-help/contextual-help-links.md "Spreadsheets").
    ['help', '/help/tabs/spreadsheets/'],
    ['privacy-policy', '/help/policies/privacy-policy/'],
    ['terms-of-service', '/help/policies/terms/'],
  ] as const) {
    const [tab] = await Promise.all([context.waitForEvent('page'), openHelpItem(page, item)]);
    await expect.poll(() => new URL(tab.url()).pathname).toBe(path);
    await tab.close();
  }
  await expect(page.locator(READY)).toBeVisible();

  await (await officeMenuItem(page, ['File', 'Details'])).click();
  const dialog = page.getByRole('dialog', { name: 'Details' });
  await expect(dialog).toBeVisible();
  const value = (row: string) =>
    dialog
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name: row, exact: true }) })
      .getByRole('cell');
  await expect(value('Owner')).toHaveText('You');
  await expect(value('Location')).toHaveText(/^My Documents/);
  await expect(value('Created')).toHaveText(/\d{4}/);
  await expect(value('Format')).toHaveText('OpenDocument spreadsheet (.ods)');
  await expect(value('Sheets')).toHaveText('1');
  await page.screenshot({ path: test.info().outputPath('spreadsheet-details.png') });
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  const name = (await page.getByRole('textbox', { name: 'Rename' }).inputValue()).trim();
  await (await officeMenuItem(page, ['File', 'Move to Trash'])).click();
  await page.waitForURL(/\/explorer\//);
  await expect(page.getByText(`“${name}” deleted`)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('moved-to-trash.png') });
  await page.getByRole('button', { name: `Undo: restore “${name}”` }).click();
  await expect(page.getByText(`“${name}” restored`)).toBeVisible();
  expectNoPageErrors(pageErrors);
});
