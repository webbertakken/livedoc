import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';

// Tools › Spelling (plan 0020 Phase 12 box 3; docs/specs/029-sheets/settings.md "Spelling", D570): an English
// spreadsheet is checked in English, so a Dutch word is misspelt there; in Dutch the card walks the misspelt words from the active cell,
// Change writes the suggestion, Add to Dictionary keeps a word in the Personal Dictionary, and none left says so.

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

test('walks the misspelt words of a Dutch spreadsheet and changes one', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();

  await typeIn(page, 'A1', 'een huiss');
  await typeIn(page, 'A2', 'goed');
  await typeIn(page, 'B3', 'Webberwoord');

  // In English (the new spreadsheet's locale) the card checks English: the Dutch "een" is misspelt there.
  await select(page, 'A1');
  await (await officeMenuItem(page, ['Tools', 'Spelling', 'Spell Check'])).click();
  const card = page.getByRole('dialog', { name: 'Spell Check' });
  await expect(card.getByText('een', { exact: true })).toBeVisible({ timeout: 20_000 });
  await card.getByRole('button', { name: 'Close' }).click();

  // File › Settings: Dutch.
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'Settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings for This Spreadsheet' });
  await settings
    .getByRole('combobox', { name: 'Locale' })
    .selectOption({ label: 'Dutch (Netherlands)' });
  await settings.getByRole('button', { name: 'Save Settings' }).click();
  await expect(settings).toBeHidden();

  // From A1: "huiss" first, its cell selected; Change writes the first suggestion.
  await select(page, 'A1');
  await (await officeMenuItem(page, ['Tools', 'Spelling', 'Spell Check'])).click();
  await expect(card.getByText('huiss', { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(nameBox(page)).toHaveValue('A1');
  const first = await card.getByRole('radio').first().locator('xpath=..').textContent();
  await page.screenshot({ path: test.info().outputPath('spell-check-card.png') });
  await card.getByRole('button', { name: 'Change' }).click();
  await expect(cell(page, `A1 een ${first?.trim()}`)).toBeAttached();

  // Then "Webberwoord" in B3; Add to Dictionary keeps it, and none are left.
  await expect(card.getByText('Webberwoord', { exact: true })).toBeVisible();
  await expect(nameBox(page)).toHaveValue('B3');
  await card.getByRole('button', { name: 'Add to Dictionary' }).click();
  await expect(card.getByText('No spelling suggestions')).toBeVisible();
  await card.getByRole('button', { name: 'Close' }).click();

  // Tools › Spelling › Personal Dictionary lists the word.
  await (await officeMenuItem(page, ['Tools', 'Spelling', 'Personal Dictionary'])).click();
  const dictionary = page.getByRole('dialog', { name: 'Personal Dictionary' });
  await expect(dictionary.getByRole('list', { name: 'Your words' })).toContainText('Webberwoord');
  await page.screenshot({ path: test.info().outputPath('personal-dictionary.png') });

  expectNoPageErrors(pageErrors);
});
