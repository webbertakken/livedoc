import { pageTextsOf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { downloadedPdf, dropPdf, pageOneDrawn, withEditing } from './pdf-document-pages';

// Combining files (docs/specs/035-pdf-documents/organising-pages.md "Combining files"): Pages > Combine files… lists
// this PDF first; PDF files added join the list, one that is no PDF is left out by its name; a row's range and its
// place in the list choose the pages and their order; Combine makes a new PDF document of them and opens it, and
// this PDF stays as it is.

test('Combine files makes one new PDF document of this PDF and a file added, in the order set', async ({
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
  const source = page.url();
  const before = new Uint8Array(await downloadedPdf(page));

  await (await officeMenuItem(page, ['Pages', 'Combine files…'])).click();
  const dialog = page.getByRole('dialog', { name: 'Combine files' });
  await expect(dialog.getByRole('listitem', { name: 'Contract' })).toBeVisible();
  await expect(dialog.getByText('Add another file to combine.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Combine' })).toBeDisabled();

  await dialog.getByLabel('Add PDF files…').setInputFiles([
    { name: 'Scan.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await textPdf(2)) },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Just words') },
  ]);
  const scan = dialog.getByRole('listitem', { name: 'Scan' });
  await expect(scan.getByText('2 pages')).toBeVisible();
  await expect(dialog.getByRole('alert')).toHaveText('notes.txt is not a PDF.');
  await expect(page.locator('[data-pdf-combine-said]')).toHaveText('1 file added.');

  await scan.getByRole('textbox', { name: 'Pages' }).fill('2');
  await scan.getByRole('button', { name: 'Move Scan up' }).click();
  await expect(scan.getByRole('button', { name: 'Move Scan down' })).toBeFocused();
  await expect(dialog.getByRole('listitem')).toHaveText([/Scan/, /Contract/]);
  await expect(dialog.getByText('Makes a PDF document of 4 pages.')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-combine-files-dialog.png') });
  await dialog.getByRole('button', { name: 'Combine' }).click();

  await page.waitForURL((url) => url.href !== source && /\/document\//.test(url.pathname), {
    timeout: 30_000,
  });
  await pageOneDrawn(page);
  await expect(page.getByText('Scan combined').first()).toBeVisible();
  const texts = await pageTextsOf(new Uint8Array(await downloadedPdf(page)));
  expect(texts.map((text) => /Page (\d)/.exec(text)?.[1] ?? '-')).toEqual(['2', '1', '2', '3']);

  await page.goto(source);
  await pageOneDrawn(page);
  expect(new Uint8Array(await downloadedPdf(page))).toEqual(before);
  expectNoPageErrors(pageErrors);
});
