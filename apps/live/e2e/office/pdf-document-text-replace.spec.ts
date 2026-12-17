import { pageTextsOf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import {
  chooseEditing,
  downloadedPdf,
  dropPdf,
  PAGE_ONE,
  pageOneDrawn,
  sha256,
  withEditing,
} from './pdf-document-pages';

// Find and replace (docs/specs/035-pdf-documents/editing-text.md "Find and replace"): Edit > Find and replace opens
// Find with its Replace row in Editing; Replace changes the current match and goes on to the next page's; Replace all
// changes every page at once and says how many, written into the downloaded file; one step of Undo takes it all back.

test('find and replace changes one match, then every page at once, as one step of undo', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const bytes = await textPdf(3);
  await dropPdf(page, 'Three pages.pdf', bytes);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  const drawnBefore = await page.locator(PAGE_ONE).screenshot();

  await page
    .getByRole('menubar', { name: 'Menu bar' })
    .getByRole('menuitem', { name: 'Edit' })
    .click();
  await page.getByRole('menuitem', { name: 'Find and replace', exact: true }).click();
  const bar = page.getByRole('search', { name: 'Find and replace in this PDF' });
  await expect(bar.getByRole('searchbox', { name: 'Find' })).toBeFocused();
  await page.keyboard.type('fox');
  await expect(bar.getByRole('status')).toHaveText('1 of 3');
  await bar.getByRole('textbox', { name: 'Replace with' }).fill('cat');
  await page.screenshot({ path: test.info().outputPath('pdf-find-replace.png') });

  // Replace: page one's fox, the next match, on page two, current.
  await bar.getByRole('button', { name: 'Replace', exact: true }).click();
  await expect(bar.getByRole('status')).toHaveText('1 of 2');
  const once = await pageTextsOf(await downloadedPdf(page));
  expect(once.map((text) => text.includes('quick brown cat'))).toEqual([true, false, false]);

  // Replace all: the rest, every page at once, and how many it replaced.
  await bar.getByRole('button', { name: 'Replace all' }).click();
  await expect(page.getByText('Replaced 2 matches.')).toBeVisible();
  await expect(bar.getByRole('status')).toHaveText('No results');
  await page.screenshot({ path: test.info().outputPath('pdf-replace-all.png') });
  const replaced = await pageTextsOf(await downloadedPdf(page));
  expect(replaced.map((text) => text.includes('quick brown cat'))).toEqual([true, true, true]);

  // One step of Undo takes Replace all back, a second the first Replace: the stored file again.
  await page.locator('[data-pdf-pages]').first().focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(bar.getByRole('status')).toHaveText('1 of 2', { timeout: 15_000 });
  await page.keyboard.press('ControlOrMeta+z');
  await expect(bar.getByRole('status')).toHaveText(/ of 3$/, { timeout: 15_000 });
  // Find closed, its tints gone: page one as it was drawn.
  await bar.getByRole('button', { name: 'Close find' }).click();
  await expect
    .poll(async () => (await page.locator(PAGE_ONE).screenshot()).equals(drawnBefore))
    .toBe(true);
  expect(sha256(await downloadedPdf(page))).toBe(sha256(bytes));
  expectNoPageErrors(pageErrors);
});
