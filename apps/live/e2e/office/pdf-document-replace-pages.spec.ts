import type { Page } from '@playwright/test';
import { pageTextsOf, pngOf, textPdf } from '@livedoc/pdf-documents/testing';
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

// Replace (docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and replacing", "In the file"): in
// Editing, Pages > Replace… asks for a PDF and From page, or a picture; Replace keeps it with the document and gives
// the page its content as one undo step, said politely; the page stands so after a reload, and the downloaded file
// holds it.

const said = (page: Page) => page.locator('[data-pdf-pages-replaced-said]');

/** Each page's number as its text says it ("Page 3"), "-" for a page with none, in the downloaded file's order. */
async function downloadedPages(page: Page): Promise<string[]> {
  const texts = await pageTextsOf(new Uint8Array(await downloadedPdf(page)));
  return texts.map((text) => /Page (\d)/.exec(text)?.[1] ?? '-');
}

test('Replace gives the page in view another PDF’s page, or a picture, kept with the document', async ({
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
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Pages', 'Replace…'])).click();
  const dialog = page.getByRole('dialog', { name: 'Replace page 1' });
  await expect(dialog.getByRole('radio', { name: 'Pages of a PDF' })).toBeChecked();
  await expect(dialog.getByRole('button', { name: 'Replace' })).toBeDisabled();
  await dialog.getByLabel('Choose a PDF…').setInputFiles({
    name: 'Scan.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await textPdf(5)),
  });
  await expect(dialog.getByText('Scan.pdf, 5 pages')).toBeVisible();
  await dialog.getByRole('textbox', { name: 'From page' }).fill('9');
  await expect(dialog.getByRole('alert')).toHaveText('From page is a page of Scan.pdf, 1 to 5.');
  await dialog.getByRole('textbox', { name: 'From page' }).fill('4');
  await expect(dialog.getByText("Page 1 takes Scan.pdf's page 4.")).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-replace-pages-dialog.png') });
  await dialog.getByRole('button', { name: 'Replace' }).click();

  await expect(said(page)).toHaveText('Page 1 replaced.');
  await expect.poll(() => downloadedPages(page), { timeout: 30_000 }).toEqual(['4', '2', '3']);
  await page.screenshot({ path: test.info().outputPath('pdf-replace-pages-replaced.png') });
  await expect(page.locator('[data-save-status]').first()).toHaveAttribute(
    'data-save-status',
    'saved',
  );

  // It stands after a reload: the file is read from the document again.
  await page.reload();
  await pageOneDrawn(page);
  await expect.poll(() => downloadedPages(page), { timeout: 30_000 }).toEqual(['4', '2', '3']);

  // A picture in its place, then one undo step gives the PDF's page back.
  await chooseEditing(page);
  await (await officeMenuItem(page, ['Pages', 'Replace…'])).click();
  await dialog.getByRole('radio', { name: 'A picture' }).check();
  await dialog.getByLabel('Choose a picture…').setInputFiles({
    name: 'red.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngOf(40, 20, [220, 30, 30, 255])),
  });
  await expect(dialog.getByText('red.png, 40 × 20 pixels')).toBeVisible();
  await dialog.getByRole('button', { name: 'Replace' }).click();
  await expect.poll(() => downloadedPages(page), { timeout: 30_000 }).toEqual(['-', '2', '3']);
  await page.screenshot({ path: test.info().outputPath('pdf-replace-pages-picture.png') });
  await (await officeMenuItem(page, ['Edit', 'Undo'])).click();
  await expect.poll(() => downloadedPages(page), { timeout: 30_000 }).toEqual(['4', '2', '3']);
  expectNoPageErrors(pageErrors);
});

test('Replace takes pages of another PDF document, chosen as a LiveDoc document', async ({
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
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Pages', 'Replace…'])).click();
  const dialog = page.getByRole('dialog', { name: 'Replace page 1' });
  await dialog.getByRole('button', { name: 'Choose a LiveDoc document…' }).click();
  await expect(dialog.getByRole('button', { name: /Roadmap/ })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Contract/ })).toHaveCount(0);
  await dialog.getByRole('button', { name: /Roadmap/ }).click();
  await expect(dialog.getByText('Roadmap, 5 pages')).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByRole('button', { name: 'Choose another document…' })).toBeFocused();
  await dialog.getByRole('textbox', { name: 'From page' }).fill('5');
  await expect(dialog.getByText("Page 1 takes Roadmap's page 5.")).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-replace-from-document-dialog.png') });
  await dialog.getByRole('button', { name: 'Replace' }).click();

  await expect(said(page)).toHaveText('Page 1 replaced.');
  await expect.poll(() => downloadedPages(page), { timeout: 30_000 }).toEqual(['5', '2', '3']);
  expectNoPageErrors(pageErrors);
});
