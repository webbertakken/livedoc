import type { Page } from '@playwright/test';
import { pageTextsOf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// Inserting, duplicating and reversing pages (docs/specs/035-pdf-documents/organising-pages.md "Moving and
// duplicating", "Inserting", "In the file"): in Editing Pages > Duplicate copies the page in view after it, Pages >
// Insert ▸ Blank page asks where, Pages > Reverse order reverses every page, and ⌘X, ⌘C and ⌘V on the thumbnails cut,
// copy and paste pages; each is one undo step, said politely, and the downloaded file holds the pages so.

const thumbnails = (page: Page) => page.getByRole('complementary', { name: 'Thumbnails' });
const thumbnail = (page: Page, at: number) =>
  thumbnails(page).locator(`[data-pdf-thumbnail="${at}"]`);
const said = (page: Page) => page.locator('[data-pdf-pages-inserted-said]');

/** How many thumbnails the panel shows. */
const shownCount = (page: Page) => thumbnails(page).locator('[data-pdf-thumbnail-page]').count();

/** Each page's number as its text says it ("Page 3"), in the downloaded file's order; a blank page reads "-". */
async function downloadedPages(page: Page): Promise<string[]> {
  const texts = await pageTextsOf(new Uint8Array(await downloadedPdf(page)));
  return texts.map((text) => /Page (\d)/.exec(text)?.[1] ?? '-');
}

test('pages are duplicated, inserted blank and reversed from the Pages menu, each one undo step', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Three pages.pdf', await textPdf(3));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await page
    .getByRole('toolbar', { name: 'Panels' })
    .getByRole('button', { name: 'Thumbnails' })
    .click();
  await chooseEditing(page);
  await thumbnail(page, 2).click();

  // Duplicate copies page 2 after it; the view goes to the copy.
  await (await officeMenuItem(page, ['Pages', 'Duplicate'])).click();
  await expect.poll(() => shownCount(page)).toBe(4);
  await expect(said(page)).toHaveText('Page 2 duplicated.');
  await expect(thumbnail(page, 3)).toHaveAttribute('aria-current', 'page');
  await expect(thumbnail(page, 3)).toHaveAttribute('data-pdf-thumbnail-drawn', 'true', {
    timeout: 15_000,
  });
  await page.screenshot({ path: test.info().outputPath('pdf-page-duplicated.png') });
  expect(await downloadedPages(page)).toEqual(['1', '2', '2', '3']);

  // Insert ▸ Blank page asks where; At the start puts it first.
  await (await officeMenuItem(page, ['Pages', 'Insert', 'Blank page'])).click();
  const dialog = page.getByRole('dialog', { name: 'Insert a blank page' });
  await expect(dialog.getByRole('radio', { name: 'After page 3' })).toBeChecked();
  await page.screenshot({ path: test.info().outputPath('pdf-blank-page-asked.png') });
  await dialog.getByRole('radio', { name: 'At the start' }).check();
  await dialog.getByRole('button', { name: 'Insert' }).click();
  await expect.poll(() => shownCount(page)).toBe(5);
  await expect(said(page)).toHaveText('Blank page inserted at the start.');
  expect(await downloadedPages(page)).toEqual(['-', '1', '2', '2', '3']);

  // One undo step takes the blank page away.
  await (await officeMenuItem(page, ['Edit', 'Undo'])).click();
  await expect.poll(() => shownCount(page)).toBe(4);

  // Reverse order reverses every page.
  await (await officeMenuItem(page, ['Pages', 'Reverse order'])).click();
  await expect(said(page)).toHaveText('Page order reversed.');
  expect(await downloadedPages(page)).toEqual(['3', '2', '2', '1']);
  expectNoPageErrors(pageErrors);
});

test('⌘X and ⌘V on the thumbnails move a page, ⌘C and ⌘V copy one', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Three pages.pdf', await textPdf(3));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await page
    .getByRole('toolbar', { name: 'Panels' })
    .getByRole('button', { name: 'Thumbnails' })
    .click();
  await chooseEditing(page);
  await expect(thumbnail(page, 3)).toBeVisible();

  // Page 1 cut, pasted on page 3: it moves after page 3.
  await thumbnail(page, 1).focus();
  await page.keyboard.press('ControlOrMeta+X');
  await expect(page.getByText(/^Page 1 cut\./)).toBeVisible();
  await thumbnail(page, 3).focus();
  await page.keyboard.press('ControlOrMeta+V');
  await expect.poll(() => downloadedPages(page)).toEqual(['2', '3', '1']);

  // A cut is held once.
  await thumbnail(page, 1).focus();
  await page.keyboard.press('ControlOrMeta+V');
  await expect(page.getByText('Cut a page or copy one first.')).toBeVisible();

  // Page 1 (now "2") copied, pasted on page 2: a copy after it.
  await thumbnail(page, 1).focus();
  await page.keyboard.press('ControlOrMeta+C');
  await thumbnail(page, 2).focus();
  await page.keyboard.press('ControlOrMeta+V');
  await expect.poll(() => shownCount(page)).toBe(4);
  await page.screenshot({ path: test.info().outputPath('pdf-page-pasted.png') });
  expect(await downloadedPages(page)).toEqual(['2', '3', '2', '1']);
  expectNoPageErrors(pageErrors);
});
