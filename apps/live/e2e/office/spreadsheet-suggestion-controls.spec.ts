import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';

// Tools › Suggestion Controls (plan 0020 Phase 12 box 3; docs/specs/029-sheets/settings.md "Suggestion controls",
// D572, D573): typing in a column offers its one fitting text, Enter takes it; Enable Autocomplete off offers nothing;
// Formula Suggestions and Formula Corrections are not offered.

const READY = '[data-spreadsheet-surface="ready"]';

const nameBox = (page: Page) => page.getByRole('textbox', { name: 'Name box' });
const cell = (page: Page, name: string) =>
  page.getByRole('grid').getByRole('gridcell', { name, exact: true });

async function select(page: Page, ref: string) {
  await nameBox(page).fill(ref);
  await nameBox(page).press('Enter');
}

async function typeIn(page: Page, ref: string, text: string) {
  await select(page, ref);
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
}

test('completes a cell from its column, and stops once Enable Autocomplete is off', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();

  await typeIn(page, 'A1', 'Banana bread');
  await typeIn(page, 'A2', 'Cherry');
  await typeIn(page, 'A3', 'Cherry pie');

  // A4: "ban" shows the rest of "Banana bread", muted; Enter saves it as the column writes it.
  await select(page, 'A4');
  await page.keyboard.type('ban');
  await expect(page.locator('[data-autocomplete]')).toHaveText('ana bread');
  await page.screenshot({ path: test.info().outputPath('autocomplete-offer.png') });
  await page.keyboard.press('Enter');
  await expect(cell(page, 'A4 Banana bread')).toBeAttached();

  // Two texts fit "Che": nothing is offered, and what was typed is saved.
  await select(page, 'A5');
  await page.keyboard.type('Che');
  await expect(page.locator('[data-autocomplete]')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(cell(page, 'A5 Che')).toBeAttached();

  // Tools › Suggestion Controls: the two LiveDoc has, each ticked; Formula Suggestions and Corrections are left out.
  const autocomplete = await officeMenuItem(page, [
    'Tools',
    'Suggestion Controls',
    'Enable Autocomplete',
  ]);
  await expect(autocomplete).toHaveAttribute('aria-checked', 'true');
  await expect(
    page.getByRole('menuitemcheckbox', { name: 'Enable Named Function Suggestions' }),
  ).toHaveAttribute('aria-checked', 'true');
  await expect(
    page.getByRole('menuitemcheckbox', { name: /Formula (Suggestions|Corrections)/ }),
  ).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('suggestion-controls-menu.png') });
  await autocomplete.click();

  // Off: "ban" offers nothing, and stays off after a reload.
  await page.reload();
  await expect(page.locator(READY)).toBeVisible();
  await select(page, 'A6');
  await page.keyboard.type('ban');
  await expect(page.locator('[data-autocomplete]')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(cell(page, 'A6 ban')).toBeAttached();
  await expect(
    await officeMenuItem(page, ['Tools', 'Suggestion Controls', 'Enable Autocomplete']),
  ).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('Escape');

  expectNoPageErrors(pageErrors);
});
