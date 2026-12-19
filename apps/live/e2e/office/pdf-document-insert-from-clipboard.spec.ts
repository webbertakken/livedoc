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

// Insert from the clipboard (docs/specs/035-pdf-documents/organising-pages.md "Inserting", "Errors"): in Editing,
// Pages > Insert ▸ From the clipboard asks where; Insert reads the clipboard, says one with nothing to insert, puts
// copied text on pages of its own in a text box, and a copied picture on a page of its size, each one undo step,
// said politely; the downloaded file holds the text.

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const thumbnails = (page: Page) => page.getByRole('complementary', { name: 'Thumbnails' });
const said = (page: Page) => page.locator('[data-pdf-pages-inserted-said]');
const shownCount = (page: Page) => thumbnails(page).locator('[data-pdf-thumbnail-page]').count();

const copyText = (page: Page, text: string) =>
  page.evaluate((words) => navigator.clipboard.writeText(words), text);

/** Puts a 400 × 200 pixel red picture on the clipboard, drawn by the page. */
const copyPicture = (page: Page) =>
  page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 200;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#e53935';
    context.fillRect(0, 0, 400, 200);
    const blob = await new Promise<Blob>((done) =>
      canvas.toBlob((made) => done(made!), 'image/png'),
    );
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  });

const insertFromClipboard = async (page: Page, where?: string) => {
  await (await officeMenuItem(page, ['Pages', 'Insert', 'From the clipboard'])).click();
  const dialog = page.getByRole('dialog', { name: 'Insert from the clipboard' });
  if (where) await dialog.getByRole('radio', { name: where }).check();
  await dialog.getByRole('button', { name: 'Insert' }).click();
  return dialog;
};

test('Insert from the clipboard puts copied text and a copied picture on pages of their own', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Contract.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  const panels = page.getByRole('toolbar', { name: 'Panels' });
  const rail = panels.getByRole('button', { name: 'Thumbnails' });
  if ((await rail.getAttribute('aria-pressed')) !== 'true') await rail.click();
  await chooseEditing(page);

  // A clipboard with nothing to insert is said in the dialog, which stays.
  await copyText(page, '   ');
  const dialog = await insertFromClipboard(page);
  await expect(dialog.getByRole('alert')).toHaveText(
    'The clipboard holds no picture or text to insert.',
  );
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  // Copied text becomes a page of its own after the page in view, its words in a text box.
  await copyText(page, 'Minutes of the meeting\r\n\r\nEveryone agreed to ship on Friday.');
  await insertFromClipboard(page);
  await expect.poll(() => shownCount(page)).toBe(3);
  await expect(said(page)).toHaveText('1 page of text inserted after page 1.');
  await expect(thumbnails(page).locator('[data-pdf-thumbnail="2"]')).toHaveAttribute(
    'data-pdf-thumbnail-drawn',
    'true',
    { timeout: 15_000 },
  );
  await page.screenshot({ path: test.info().outputPath('pdf-insert-from-clipboard-text.png') });
  await expect(page.locator('[data-save-status]').first()).toHaveAttribute(
    'data-save-status',
    'saved',
  );
  await expect
    .poll(async () => (await pageTextsOf(new Uint8Array(await downloadedPdf(page))))[1] ?? '', {
      timeout: 30_000,
    })
    .toContain('Everyone agreed to ship on Friday.');

  // A copied picture becomes a page of its size at the end; one undo step takes it away.
  await copyPicture(page);
  await insertFromClipboard(page, 'At the end');
  await expect.poll(() => shownCount(page)).toBe(4);
  await expect(said(page)).toHaveText('Picture inserted at the end.');
  await expect(thumbnails(page).locator('[data-pdf-thumbnail="4"]')).toHaveAttribute(
    'data-pdf-thumbnail-drawn',
    'true',
    { timeout: 15_000 },
  );
  await page.screenshot({ path: test.info().outputPath('pdf-insert-from-clipboard-picture.png') });
  await (await officeMenuItem(page, ['Edit', 'Undo'])).click();
  await expect.poll(() => shownCount(page)).toBe(3);
  expectNoPageErrors(pageErrors);
});
