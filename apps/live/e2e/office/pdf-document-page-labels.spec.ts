import type { Page } from '@playwright/test';
import { pageLabelsOf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// Page labels (docs/specs/035-pdf-documents/organising-pages.md "Page labels"): Pages > Page labels… labels a range
// of pages by a style, a prefix and a start, said politely; the thumbnails name each page by its label; a range keeps
// to its place as its first page moves; one undo step takes it back; the downloaded file labels its pages so.

const thumbnails = (page: Page) => page.getByRole('complementary', { name: 'Thumbnails' });

/** The thumbnails' names, top to bottom: "Page 1, i", or "Page 3" where the label is the number. */
const named = (page: Page) =>
  thumbnails(page)
    .locator('[data-pdf-thumbnail-page]')
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')));

test('Page labels labels a range, kept to its place as pages move, undone in one step, and downloaded', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Four pages.pdf', await textPdf(4));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await page
    .getByRole('toolbar', { name: 'Panels' })
    .getByRole('button', { name: 'Thumbnails' })
    .click();
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Pages', 'Page labels…'])).click();
  const dialog = page.getByRole('dialog', { name: 'Page labels' });
  await expect(dialog.getByLabel('From page')).toHaveValue('1');
  await dialog.getByLabel('To page').fill('2');
  await dialog.getByRole('combobox', { name: 'Style' }).selectOption('i');
  await dialog.getByLabel('Start at').fill('0');
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Start at a whole number from 1 to 99,999.');
  await dialog.getByLabel('Start at').fill('1');
  await expect(dialog.locator('[data-pdf-labels-line]')).toHaveText('Labels: i, ii');
  await page.screenshot({ path: test.info().outputPath('pdf-page-labels-dialog.png') });
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('[data-pdf-pages-labelled-said]')).toHaveText(
    'Pages 1 to 2 labelled i to ii.',
  );
  await expect.poll(() => named(page)).toEqual(['Page 1, i', 'Page 2, ii', 'Page 3', 'Page 4']);
  await page.screenshot({ path: test.info().outputPath('pdf-page-labels-thumbnails.png') });
  // The file calls the pages after the range by their numbers.
  expect(await pageLabelsOf(new Uint8Array(await downloadedPdf(page)))).toEqual([
    'i',
    'ii',
    '3',
    '4',
  ]);

  // Page 1, the range's first, moved to page 3: its range stays at its place, on the page now first; page 3 started a
  // range of no label as Apply kept it called by its number, and keeps it where it goes.
  await page.getByRole('button', { name: 'Page 1, i' }).click();
  await (await officeMenuItem(page, ['Pages', 'Move to…'])).click();
  const moving = page.getByRole('dialog', { name: 'Move page 1' });
  await moving.getByLabel('To page').fill('3');
  await moving.getByLabel('To page').press('Enter');
  await expect.poll(() => named(page)).toEqual(['Page 1, i', 'Page 2', 'Page 3', 'Page 4']);

  // One undo takes the move back, the next the labels.
  await (await officeMenuItem(page, ['Edit', 'Undo'])).click();
  await (await officeMenuItem(page, ['Edit', 'Undo'])).click();
  await expect.poll(() => named(page)).toEqual(['Page 1', 'Page 2', 'Page 3', 'Page 4']);
  expectNoPageErrors(pageErrors);
});
