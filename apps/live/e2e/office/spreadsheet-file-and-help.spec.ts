import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';

// A spreadsheet's File and Help as every kind's (docs/specs/029-sheets/surface.md "Menu bar", files-and-print.md
// "Copies, sharing and publishing"; office-shell.md "Help's pages"): Help's pages open in a new browser tab, leaving
// the spreadsheet as it was; File › Move to Trash asks nothing, goes to the Explorer, which says the spreadsheet was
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

test('Help’s pages open in a new tab, and Move to Trash bins the spreadsheet with an Undo', async ({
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
    ['help', '/help/'],
    ['privacy-policy', '/help/policies/privacy-policy/'],
    ['terms-of-service', '/help/policies/terms/'],
  ] as const) {
    const [tab] = await Promise.all([context.waitForEvent('page'), openHelpItem(page, item)]);
    await expect.poll(() => new URL(tab.url()).pathname).toBe(path);
    await tab.close();
  }
  await expect(page.locator(READY)).toBeVisible();

  const name = (await page.getByRole('textbox', { name: 'Rename' }).inputValue()).trim();
  await (await officeMenuItem(page, ['File', 'Move to Trash'])).click();
  await page.waitForURL(/\/explorer\//);
  await expect(page.getByText(`“${name}” deleted`)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('moved-to-trash.png') });
  await page.getByRole('button', { name: `Undo: restore “${name}”` }).click();
  await expect(page.getByText(`“${name}” restored`)).toBeVisible();
  expectNoPageErrors(pageErrors);
});
