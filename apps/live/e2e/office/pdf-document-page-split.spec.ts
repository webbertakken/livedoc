import { expect, expectNoPageErrors, test } from '../fixtures';
import { textPdf } from '@livedoc/pdf-documents/testing';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// Splitting (docs/specs/035-pdf-documents/organising-pages.md "Splitting"): Pages > Split… opens Split pages, which
// says how many documents a choice makes; Split makes them beside this PDF, which stays as it is, and says so; a
// choice that makes one document is refused under its field.

test('Split makes a document of each two pages, beside this one, which stays as it is', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Five pages.pdf', await textPdf(5));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  const before = new Uint8Array(await downloadedPdf(page));

  await (await officeMenuItem(page, ['Pages', 'Split…'])).click();
  const dialog = page.getByRole('dialog', { name: 'Split pages' });
  await expect(dialog.getByText('Makes 3 PDF documents.')).toBeVisible();
  await expect(dialog.getByRole('radio', { name: 'Top-level bookmarks' })).toBeDisabled();

  // One document is no split: said under the field, nothing made.
  await dialog.getByRole('textbox', { name: 'Pages a document' }).fill('5');
  await dialog.getByRole('button', { name: 'Split' }).click();
  await expect(dialog.getByRole('alert')).toHaveText(
    'This makes one PDF document. Choose fewer pages a document, or more places to split.',
  );
  await dialog.getByRole('textbox', { name: 'Pages a document' }).fill('2');
  await page.screenshot({ path: test.info().outputPath('pdf-page-split-dialog.png') });
  await dialog.getByRole('button', { name: 'Split' }).click();

  await expect(page.locator('[data-pdf-pages-split-said]')).toHaveText(
    '3 PDF documents made, beside this one.',
    { timeout: 30_000 },
  );
  expect(new Uint8Array(await downloadedPdf(page))).toEqual(before);

  await page.goto('/explorer/all');
  for (const part of [1, 2, 3])
    await expect(page.getByText(`Five pages part ${part}`).first()).toBeVisible({
      timeout: 15_000,
    });
  expectNoPageErrors(pageErrors);
});

test('Split from the organise view parts after the pages selected there', async ({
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
  await chooseEditing(page);
  await (await officeMenuItem(page, ['Pages', 'Organise pages'])).click();
  const toolbar = page.getByRole('toolbar', { name: 'Selected pages' });
  const field = toolbar.getByRole('textbox', { name: 'Select pages' });
  await field.fill('1, 3');
  await field.press('Enter');
  await toolbar.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Split…' }).click();

  const dialog = page.getByRole('dialog', { name: 'Split pages' });
  await expect(dialog.getByRole('radio', { name: 'After pages' })).toBeChecked();
  await expect(dialog.getByRole('textbox', { name: 'Split after pages' })).toHaveValue('1, 3');
  await expect(dialog.getByText('Makes 3 PDF documents.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Split' }).click();
  await expect(page.locator('[data-pdf-pages-split-said]')).toHaveText(
    '3 PDF documents made, beside this one.',
    { timeout: 30_000 },
  );
  expectNoPageErrors(pageErrors);
});
