import type { Page } from '@playwright/test';
import { linksPdf, pageTextsOf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// Deleting pages (docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and replacing", "In the
// file"): in Editing Pages > Delete deletes the page in view, Delete on a thumbnail its page, ⌘⇧D the page in view;
// each is one undo step, said politely; a delete of a page a link leads to is asked first; the last page is never
// deleted; and the downloaded file holds no deleted page.

const thumbnails = (page: Page) => page.getByRole('complementary', { name: 'Thumbnails' });
const thumbnail = (page: Page, at: number) =>
  thumbnails(page).locator(`[data-pdf-thumbnail="${at}"]`);
const said = (page: Page) => page.locator('[data-pdf-pages-deleted-said]');

/** Each page's number as its text says it ("Page 3"), in the downloaded file's order. */
async function downloadedPages(page: Page): Promise<string[]> {
  const texts = await pageTextsOf(new Uint8Array(await downloadedPdf(page)));
  return texts.map((text) => /Page (\d)/.exec(text)?.[1] ?? '?');
}

/** The pages' names as the thumbnails show them, top to bottom. */
const shown = (page: Page) =>
  thumbnails(page)
    .locator('[data-pdf-thumbnail-page]')
    .evaluateAll((buttons) =>
      buttons.map((button) => button.getAttribute('data-pdf-thumbnail-page')),
    );

async function openWithThumbnails(page: Page, name: string, bytes: Uint8Array) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, name, bytes);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await page
    .getByRole('toolbar', { name: 'Panels' })
    .getByRole('button', { name: 'Thumbnails' })
    .click();
}

test('pages are deleted by Pages > Delete, a thumbnail’s Delete and ⌘⇧D, each one undo step, and downloaded without them', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await openWithThumbnails(page, 'Six pages.pdf', await textPdf(6));
  await expect(thumbnail(page, 2)).toHaveAttribute('data-pdf-thumbnail-drawn', 'true', {
    timeout: 15_000,
  });
  const stored = await shown(page);
  expect(stored).toHaveLength(6);

  // Editing: page 2 in view, Pages > Delete deletes it at once; the view goes to the page that followed.
  await chooseEditing(page);
  await thumbnail(page, 2).click();
  await (await officeMenuItem(page, ['Pages', 'Delete'])).click();
  await expect.poll(() => shown(page)).toEqual([stored[0], ...stored.slice(2)]);
  await expect(said(page)).toHaveText('Page 2 deleted.');
  await expect(thumbnail(page, 2)).toHaveAttribute('aria-current', 'page');
  await expect(thumbnail(page, 2)).toHaveAttribute('data-pdf-thumbnail-page', stored[2]!);
  expect(await downloadedPages(page)).toEqual(['1', '3', '4', '5', '6']);

  // One undo step brings it back.
  await (await officeMenuItem(page, ['Edit', 'Undo'])).click();
  await expect.poll(() => shown(page)).toEqual(stored);

  // Delete on page 5's thumbnail deletes that page.
  await thumbnail(page, 5).focus();
  await page.keyboard.press('Delete');
  await expect.poll(() => shown(page)).toEqual([...stored.slice(0, 4), stored[5]]);
  await expect(said(page)).toHaveText('Page 5 deleted.');

  // ⌘⇧D deletes the page in view: page 1.
  await thumbnail(page, 1).click();
  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('ControlOrMeta+Shift+D');
  await expect.poll(() => shown(page)).toEqual([...stored.slice(1, 4), stored[5]]);
  await page.screenshot({ path: test.info().outputPath('pdf-pages-deleted.png') });
  expect(await downloadedPages(page)).toEqual(['2', '3', '4', '6']);
  expectNoPageErrors(pageErrors);
});

test('a page a link leads to is asked about first, and the last page is never deleted', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await openWithThumbnails(page, 'Linked pages.pdf', linksPdf());
  await chooseEditing(page);
  await expect(thumbnail(page, 2)).toBeVisible();
  const stored = await shown(page);

  // Page one links to page two: deleting page two asks first, saying so; Cancel keeps it.
  await thumbnail(page, 2).focus();
  await page.keyboard.press('Delete');
  const dialog = page.getByRole('dialog', { name: 'Delete page 2?' });
  await expect(dialog).toContainText('1 link points to this page. It will go nowhere.');
  await page.screenshot({ path: test.info().outputPath('pdf-page-delete-asked.png') });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  expect(await shown(page)).toEqual(stored);

  // Delete deletes it; the link on page one goes nowhere.
  await thumbnail(page, 2).focus();
  await page.keyboard.press('Delete');
  await page
    .getByRole('dialog', { name: 'Delete page 2?' })
    .getByRole('button', { name: 'Delete' })
    .click();
  await expect.poll(() => shown(page)).toEqual([stored[0]]);
  await expect(page.getByRole('button', { name: 'Link that goes nowhere' })).toHaveCount(1);

  // The last page stays: said as an error.
  await (await officeMenuItem(page, ['Pages', 'Delete'])).click();
  await expect(page.getByText('A PDF needs at least one page.')).toBeVisible();
  expect(await shown(page)).toEqual([stored[0]]);
  expectNoPageErrors(pageErrors);
});
