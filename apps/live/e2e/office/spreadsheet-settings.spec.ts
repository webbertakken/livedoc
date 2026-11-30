import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';

// File › Settings' Default Font (plan 0020 Phase 12; docs/specs/029-sheets/settings.md "Spreadsheet settings", D577):
// the theme's font, saved with the settings; every cell that sets none draws in it, the workbook keeps it, and Undo
// saves the settings as they were.

const READY = '[data-spreadsheet-surface="ready"]';

const fontOf = (page: Page, text: string) =>
  page
    .locator('[data-sheet-text]')
    .filter({ hasText: new RegExp(`^${text}$`) })
    .evaluate((el) => getComputedStyle(el).fontFamily);

async function openSettings(page: Page) {
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'Settings' }).click();
  return page.getByRole('dialog', { name: 'Settings for This Spreadsheet' });
}

test('Default Font sets the theme’s font, kept by the workbook and undone with the settings', async ({
  page,
  pageErrors,
}, testInfo) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 860 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
  const nameBox = page.getByRole('textbox', { name: 'Name box' });
  await nameBox.fill('A1');
  await nameBox.press('Enter');
  await page.keyboard.type('Total');
  await page.keyboard.press('Enter');
  expect(await fontOf(page, 'Total')).toContain('Arial');

  const dialog = await openSettings(page);
  const font = dialog.getByRole('combobox', { name: 'Default Font' });
  await expect(font).toHaveValue('Arial');
  await font.selectOption('Roboto');
  await page.screenshot({
    path: testInfo.outputPath('default-font.png'),
    animations: 'disabled',
  });
  const saved = page.waitForResponse(
    (r) => r.url().includes('/workbook') && r.request().method() !== 'GET',
  );
  await dialog.getByRole('button', { name: 'Save Settings' }).click();
  expect((await saved).status()).toBe(200);
  await expect(dialog).toBeHidden();
  await expect.poll(() => fontOf(page, 'Total')).toContain('Roboto');

  await page.reload();
  await expect(page.locator(READY)).toBeVisible();
  await expect.poll(() => fontOf(page, 'Total')).toContain('Roboto');
  const again = await openSettings(page);
  await expect(again.getByRole('combobox', { name: 'Default Font' })).toHaveValue('Roboto');
  await again.getByRole('button', { name: 'Cancel' }).click();

  // Undo saves the settings as they were.
  const third = await openSettings(page);
  await third.getByRole('combobox', { name: 'Default Font' }).selectOption('Lexend');
  await third.getByRole('button', { name: 'Save Settings' }).click();
  await expect(third).toBeHidden();
  await expect.poll(() => fontOf(page, 'Total')).toContain('Lexend');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => fontOf(page, 'Total')).toContain('Roboto');
  expectNoPageErrors(pageErrors);
});
