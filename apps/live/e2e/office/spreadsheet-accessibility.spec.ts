import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';

// Tools › Accessibility (plan 0020 Phase 12 box 3; docs/specs/029-sheets/settings.md "Accessibility settings",
// D574-D576): Ctrl+Alt+Z turns screen reader support on and says so, the Accessibility menu shows after Help, its
// Accessibility Settings opens the dialog, and Announce formula on cell focus adds the active cell's formula.

const READY = '[data-spreadsheet-surface="ready"]';

const nameBox = (page: Page) => page.getByRole('textbox', { name: 'Name box' });

async function select(page: Page, ref: string) {
  await nameBox(page).fill(ref);
  await nameBox(page).press('Enter');
}

async function typeIn(page: Page, ref: string, text: string) {
  await select(page, ref);
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
}

const activeSaid = (page: Page) =>
  page.evaluate(() => {
    const grid = document.querySelector('[role="grid"][aria-activedescendant]');
    const id = grid?.getAttribute('aria-activedescendant');
    return id ? (document.getElementById(id)?.textContent ?? null) : null;
  });

test('turns on screen reader support, opens the Accessibility menu and announces formulas', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();

  await typeIn(page, 'A1', '2');
  await typeIn(page, 'A2', '=A1*3');
  await select(page, 'A2');
  await expect.poll(() => activeSaid(page)).toBe('A2 6');

  // No Accessibility menu until screen reader support is on.
  const menubar = page.getByRole('menubar', { name: 'Menu bar' });
  await expect(menubar.getByRole('menuitem', { name: 'Accessibility' })).toHaveCount(0);
  await page.keyboard.press('Control+Alt+z');
  await expect(
    page.getByRole('status').filter({ hasText: 'Screen reader support enabled' }),
  ).toBeAttached();
  await expect(menubar.getByRole('menuitem', { name: 'Accessibility' })).toBeVisible();

  // Accessibility › Accessibility Settings: Announce formula on cell focus shows under screen reader support.
  await (await officeMenuItem(page, ['Accessibility', 'Accessibility Settings'])).click();
  const dialog = page.getByRole('dialog', { name: 'Accessibility settings' });
  await expect(
    dialog.getByRole('checkbox', { name: 'Turn on screen reader support' }),
  ).toBeChecked();
  await dialog.getByRole('checkbox', { name: 'Announce formula on cell focus' }).check();
  await page.screenshot({ path: test.info().outputPath('accessibility-settings.png') });
  await dialog.getByRole('button', { name: 'OK' }).click();
  await expect(dialog).toHaveCount(0);

  await select(page, 'A2');
  await expect.poll(() => activeSaid(page)).toBe('A2 6, formula =A1*3');

  // Tools › Accessibility turns it off again: the menu goes, the formula is no longer said.
  // The menu bar holds an Accessibility menu too while support is on: the item is the Tools menu's.
  await menubar.getByRole('menuitem', { name: 'Tools' }).click();
  await page
    .getByRole('menu')
    .getByRole('menuitem', { name: 'Accessibility', exact: true })
    .click();
  await dialog.getByRole('checkbox', { name: 'Turn on screen reader support' }).uncheck();
  await expect(
    dialog.getByRole('checkbox', { name: 'Announce formula on cell focus' }),
  ).toHaveCount(0);
  await dialog.getByRole('button', { name: 'OK' }).click();
  await expect(menubar.getByRole('menuitem', { name: 'Accessibility' })).toHaveCount(0);
  await expect.poll(() => activeSaid(page)).toBe('A2 6');

  expectNoPageErrors(pageErrors);
});
