import { pageContentsOf, pageTextsOf, pngOf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  pageShot,
  withEditing,
} from './pdf-document-pages';

// Watermarks (docs/specs/035-pdf-documents/document-tools.md "A watermark"): in Editing, Insert > Watermark > Add…
// opens the fields on the defaults; Add writes the watermark on every page; Update opens it again, and Remove takes it
// out of the file. A picture chosen is kept as it is read, drawn at its scale, and written as one form every page draws.

test('a watermark is added, drawn, written, updated and removed', async ({ page, pageErrors }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Report.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Insert', 'Watermark', 'Add…'])).click();
  const dialog = page.getByRole('dialog', { name: 'Add watermark' });
  await expect(dialog.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'Text' }).fill('CONFIDENTIAL');
  await dialog.getByRole('textbox', { name: 'Opacity' }).fill('30');
  // Upright, so the file's text reads as one word.
  await dialog.getByRole('combobox', { name: 'Rotation' }).selectOption('none');
  // Sized relative to the page: its words span most of its width.
  await dialog.getByRole('checkbox', { name: 'Relative to the page' }).check();
  await expect(dialog.getByRole('textbox', { name: 'Size' })).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'Scale' }).fill('80');
  await expect(dialog.getByText('Watermark: CONFIDENTIAL')).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('pdf-watermark-dialog.png'),
    animations: 'disabled',
  });
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-pdf-watermark-said]')).toHaveText('Watermark added.');
  await page.screenshot({
    path: test.info().outputPath('pdf-watermark-page.png'),
    animations: 'disabled',
  });
  const texts = await pageTextsOf(new Uint8Array(await downloadedPdf(page)));
  expect(texts.every((text) => text.includes('CONFIDENTIAL'))).toBe(true);

  // Update opens the only watermark at once, its words as written.
  await (await officeMenuItem(page, ['Insert', 'Watermark', 'Update…'])).click();
  const update = page.getByRole('dialog', { name: 'Update watermark' });
  await expect(update.getByRole('textbox', { name: 'Text' })).toHaveValue('CONFIDENTIAL');
  await update.getByRole('textbox', { name: 'Text' }).fill('DRAFT');
  // Printed only: written in optional content of its own.
  await update.getByRole('checkbox', { name: 'Show on screen' }).uncheck();
  await expect(update.getByRole('checkbox', { name: 'Show when printing' })).toBeDisabled();
  await update.getByRole('button', { name: 'Update', exact: true }).click();
  await expect(page.locator('[data-pdf-watermark-said]')).toHaveText('Watermark updated.');
  const printed = await pageContentsOf(new Uint8Array(await downloadedPdf(page)));
  for (const content of printed) expect(content).toMatch(/\/OC\s*\/LdWm0\s*BDC/);

  await (await officeMenuItem(page, ['Insert', 'Watermark', 'Remove'])).click();
  await expect(page.locator('[data-pdf-watermark-said]')).toHaveText('Watermark removed.');
  const after = await pageTextsOf(new Uint8Array(await downloadedPdf(page)));
  expect(after.some((text) => text.includes('DRAFT') || text.includes('CONFIDENTIAL'))).toBe(false);
  expectNoPageErrors(pageErrors);
});

test('a picture watermark is chosen, drawn and written', async ({ page, pageErrors }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Report.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  const before = await pageShot(page);

  await (await officeMenuItem(page, ['Insert', 'Watermark', 'Add…'])).click();
  const dialog = page.getByRole('dialog', { name: 'Add watermark' });
  await dialog.getByRole('radio', { name: 'A picture' }).check();
  await expect(dialog.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
  await dialog.locator('[data-pdf-watermark-file="picture"]').setInputFiles({
    name: 'Seal.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngOf(240, 120, [200, 30, 40, 255])),
  });
  await expect(dialog.locator('[data-pdf-watermark-chosen]')).toHaveText('Seal.png');
  await expect(dialog.getByRole('textbox', { name: 'Scale' })).toHaveValue('50');
  await expect(dialog.getByText('Watermark: Seal.png')).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('pdf-watermark-picture-dialog.png'),
    animations: 'disabled',
  });
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('[data-pdf-watermark-said]')).toHaveText('Watermark added.');
  // The picture is drawn on the page.
  await expect.poll(async () => (await pageShot(page)).equals(before)).toBe(false);
  await page.screenshot({
    path: test.info().outputPath('pdf-watermark-picture-page.png'),
    animations: 'disabled',
  });
  const contents = await pageContentsOf(new Uint8Array(await downloadedPdf(page)));
  expect(contents).toHaveLength(2);
  for (const content of contents) expect(content).toMatch(/\/Subtype\s*\/Watermark[^]*Do/);
  expectNoPageErrors(pageErrors);
});
