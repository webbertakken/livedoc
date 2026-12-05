import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';

// The Paste formatting chip (plan 0020 Phase 18; docs/specs/029-sheets/grid-and-editing.md "Clipboard", D822): a paste
// carrying formats shows the chip; each pick rewrites the pasted cells over the cells as they were, one undo step.

const READY = '[data-spreadsheet-surface="ready"]';

const nameBox = (page: Page) => page.getByRole('textbox', { name: 'Name box' });
const chip = (page: Page) => page.getByRole('button', { name: 'Paste formatting' });

async function select(page: Page, ref: string) {
  await nameBox(page).fill(ref);
  await nameBox(page).press('Enter');
}

async function typeIn(page: Page, ref: string, text: string) {
  await select(page, ref);
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
}

async function inputOf(page: Page, ref: string): Promise<string> {
  await select(page, ref);
  return page.getByRole('textbox', { name: 'Formula bar' }).first().inputValue();
}

async function pick(page: Page, name: string) {
  await chip(page).click();
  const menu = page.getByRole('menu', { name: 'Paste formatting' });
  await menu.getByRole('menuitemradio', { name: new RegExp(name) }).click();
}

test('the Paste formatting chip re-pastes as values or formats, one undo step each', async ({
  page,
  context,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
  await typeIn(page, 'A1', '5');
  await typeIn(page, 'C4', 'was');
  await select(page, 'A1');
  await page.keyboard.press('ControlOrMeta+b');

  await page.keyboard.press('ControlOrMeta+c');
  await select(page, 'C4');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(chip(page)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('paste-chip.png') });
  await chip(page).click();
  await expect(page.getByRole('menuitemradio', { name: /Keep Source Formatting/ })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.screenshot({ path: test.info().outputPath('paste-chip-menu.png') });
  await page.keyboard.press('Escape');

  await pick(page, 'Paste Format Only');
  await expect(page.getByRole('textbox', { name: 'Formula bar' }).first()).toHaveValue('was');
  await pick(page, 'Paste Values Only');
  await expect(page.getByRole('textbox', { name: 'Formula bar' }).first()).toHaveValue('5');

  // One undo takes the last pick back; the cells changed, the chip goes.
  await page.getByRole('grid').focus();
  await page.keyboard.press('Control+z');
  expect(await inputOf(page, 'C4')).toBe('was');
  await expect(chip(page)).toBeHidden();
  expectNoPageErrors(pageErrors);
});
