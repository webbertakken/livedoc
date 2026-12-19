import type { Page } from '@playwright/test';
import { outlinePdf, pageTextsOf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, mintSignedGuest, test } from '../fixtures';
import { asGuest } from '../home-seed';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// Insert from a PDF (docs/specs/035-pdf-documents/organising-pages.md "Inserting", "In the file"): in Editing, Pages >
// Insert ▸ From a PDF… asks for a file; once read it shows the file's pages, takes a range and where they go; Insert
// keeps the file with the document and inserts its pages as one undo step, said politely; the pages stand after a
// reload, and the downloaded file holds them.

const thumbnails = (page: Page) => page.getByRole('complementary', { name: 'Thumbnails' });
const said = (page: Page) => page.locator('[data-pdf-pages-inserted-said]');
const shownCount = (page: Page) => thumbnails(page).locator('[data-pdf-thumbnail-page]').count();

/** Each page's number as its text says it ("Page 3"), in the downloaded file's order. */
async function downloadedPages(page: Page): Promise<string[]> {
  const texts = await pageTextsOf(new Uint8Array(await downloadedPdf(page)));
  return texts.map((text) => /Page (\d)/.exec(text)?.[1] ?? '-');
}

const showThumbnails = (page: Page) =>
  page.getByRole('toolbar', { name: 'Panels' }).getByRole('button', { name: 'Thumbnails' }).click();

test('Insert from a PDF puts a file’s pages chosen after the page in view, kept with the document', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Contract.pdf', await textPdf(3));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await showThumbnails(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Pages', 'Insert', 'From a PDF…'])).click();
  const dialog = page.getByRole('dialog', { name: 'Insert pages from a PDF' });
  await expect(dialog.getByText('Or drop a PDF here.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Insert' })).toBeDisabled();

  // A file that is no PDF is said; a PDF chosen shows its pages.
  await dialog.getByLabel('Choose a PDF…').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Just words'),
  });
  await expect(dialog.getByRole('alert')).toHaveText('Choose a PDF file, or a LiveDoc document.');
  await dialog.getByLabel('Choose a PDF…').setInputFiles({
    name: 'Scan.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await textPdf(5)),
  });
  await expect(dialog.getByText('Scan.pdf, 5 pages')).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Pages' }).fill('4-5');
  await expect(dialog.getByRole('radio', { name: 'After page 1' })).toBeChecked();
  await page.screenshot({ path: test.info().outputPath('pdf-insert-from-pdf-dialog.png') });
  await dialog.getByRole('button', { name: 'Insert' }).click();

  await expect.poll(() => shownCount(page)).toBe(5);
  await expect(said(page)).toHaveText('2 pages inserted after page 1.');
  await expect(thumbnails(page).locator('[data-pdf-thumbnail="2"]')).toHaveAttribute(
    'data-pdf-thumbnail-drawn',
    'true',
    { timeout: 15_000 },
  );
  await page.screenshot({ path: test.info().outputPath('pdf-insert-from-pdf-inserted.png') });
  expect(await downloadedPages(page)).toEqual(['1', '4', '5', '2', '3']);
  await expect(page.locator('[data-save-status]').first()).toHaveAttribute(
    'data-save-status',
    'saved',
  );

  // The pages stand after a reload: the file is read from the document again.
  await page.reload();
  await pageOneDrawn(page);
  await expect
    .poll(() => downloadedPages(page), { timeout: 30_000 })
    .toEqual(['1', '4', '5', '2', '3']);

  // One undo step takes them away; the Thumbnails panel stays open across the reload.
  await chooseEditing(page);
  await (await officeMenuItem(page, ['Pages', 'Insert', 'From a PDF…'])).click();
  await dialog.getByLabel('Choose a PDF…').setInputFiles({
    name: 'Scan.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await textPdf(5)),
  });
  await dialog.getByRole('radio', { name: 'At the end' }).check();
  await dialog.getByRole('button', { name: 'Insert' }).click();
  await expect.poll(() => shownCount(page)).toBe(10);
  await (await officeMenuItem(page, ['Edit', 'Undo'])).click();
  await expect.poll(() => shownCount(page)).toBe(5);
  expectNoPageErrors(pageErrors);
});

test('Insert from a LiveDoc document puts another PDF document’s pages chosen where asked', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const owner = await mintSignedGuest(page.request);
  await asGuest(page, owner);
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Roadmap.pdf', await textPdf(5), { byAddress: true });
  await pageOneDrawn(page);
  await page.goto('/explorer/all');
  await dropPdf(page, 'Contract.pdf', await textPdf(3), { byAddress: true });
  await pageOneDrawn(page);
  await showThumbnails(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Pages', 'Insert', 'From a LiveDoc document…'])).click();
  const chooser = page.getByRole('dialog', { name: 'Insert pages from a LiveDoc document' });
  await expect(chooser.getByRole('button', { name: /Roadmap/ })).toBeVisible();
  await expect(chooser.getByRole('button', { name: /Contract/ })).toHaveCount(0);
  await chooser.getByRole('button', { name: /Roadmap/ }).click();
  await expect(chooser.getByText('Roadmap, 5 pages')).toBeVisible({ timeout: 30_000 });
  await chooser.getByRole('textbox', { name: 'Pages' }).fill('4-5');
  await chooser.getByRole('radio', { name: 'At the end' }).check();
  await page.screenshot({ path: test.info().outputPath('pdf-insert-from-document-dialog.png') });
  await chooser.getByRole('button', { name: 'Insert' }).click();

  await expect.poll(() => shownCount(page)).toBe(5);
  await expect(said(page)).toHaveText('2 pages inserted at the end.');
  expect(await downloadedPages(page)).toEqual(['1', '2', '3', '4', '5']);
  expectNoPageErrors(pageErrors);
});

// organising-pages.md "Inserting": Include bookmarks puts the file's bookmarks under one named for it; undone, gone.
test('Insert from a PDF brings the file’s bookmarks under one named for it', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Contract.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Pages', 'Insert', 'From a PDF…'])).click();
  const dialog = page.getByRole('dialog', { name: 'Insert pages from a PDF' });
  await dialog.getByLabel('Choose a PDF…').setInputFiles({
    name: 'Book.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(outlinePdf()),
  });
  await expect(dialog.getByText('Book.pdf, 2 pages')).toBeVisible();
  await expect(dialog.getByRole('checkbox', { name: 'Include bookmarks' })).toBeChecked();
  await dialog.getByRole('radio', { name: 'At the end' }).check();
  await page.screenshot({ path: test.info().outputPath('pdf-insert-bookmarks-dialog.png') });
  await dialog.getByRole('button', { name: 'Insert' }).click();
  await expect(said(page)).toHaveText('2 pages inserted at the end.');

  const outlineButton = page
    .getByRole('toolbar', { name: 'Panels' })
    .getByRole('button', { name: 'Outline' });
  if ((await outlineButton.getAttribute('aria-pressed')) !== 'true') await outlineButton.click();
  const tree = page.getByRole('tree', { name: 'Bookmarks' });
  await expect(tree.getByRole('treeitem')).toHaveText(['Book']);
  await tree.getByRole('treeitem', { name: 'Book', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(tree.getByRole('treeitem')).toHaveText([
    'Book',
    'Chapter 1',
    'Website',
    'Run it',
    'Elsewhere',
  ]);
  // The branch leads to the first page inserted: page 3 of 4.
  await tree.getByRole('treeitem', { name: 'Book', exact: true }).click();
  await expect(
    page.getByRole('group', { name: 'Page and zoom' }).getByRole('textbox', { name: 'Page' }),
  ).toHaveValue('3');
  await page.screenshot({ path: test.info().outputPath('pdf-insert-bookmarks-outline.png') });

  // One undo step takes the pages and their bookmarks away.
  await (await officeMenuItem(page, ['Edit', 'Undo'])).click();
  await expect(tree.getByRole('treeitem', { name: 'Book', exact: true })).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});
