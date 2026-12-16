import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { columnsPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import {
  chooseEditing,
  downloadedPdf,
  dropPdf,
  PAGE_ONE,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// The Font control (docs/specs/035-pdf-documents/editing-text.md "Formatting"): with the caret in a text box, the
// toolbar's Font is the file's font until a document font is chosen; its menu lists the file's font first, then the
// document fonts; a chosen family is drawn by the engine and embedded in the downloaded file as a subset.

/** The text a PDF's first page holds, and the fonts it embeds, as poppler reads them. */
function popplerOf(bytes: Uint8Array): { text: string; fonts: string } {
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-text-font-')), 'font.pdf');
  writeFileSync(file, bytes);
  return {
    text: execFileSync('pdftotext', ['-f', '1', '-l', '1', file, '-'], { encoding: 'utf8' }),
    fonts: execFileSync('pdffonts', [file], { encoding: 'utf8' }),
  };
}

test('a text box set in a document font from the toolbar, drawn and written into the file', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Two columns.pdf', await columnsPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  const toolbar = page.getByRole('toolbar', { name: 'Toolbar' });

  const heading = page.locator(`${PAGE_ONE} [data-pdf-text-box]`).first();
  const box = (await heading.boundingBox())!;
  await heading.click({ position: { x: 4, y: box.height / 2 } });
  const field = page.locator(`${PAGE_ONE} [data-pdf-text-field]`);
  await expect(field).toBeFocused();
  const drawn = await page.locator(PAGE_ONE).screenshot();

  // The Font is the file's Helvetica; its menu holds it first, then the document fonts, with no More fonts.
  const font = toolbar.getByRole('button', { name: 'Font: Helvetica' });
  await font.click();
  await expect(page.getByRole('menuitem', { name: 'More fonts' })).toHaveCount(0);
  await expect(page.getByRole('menuitemradio').first()).toHaveAccessibleName('Helvetica');
  await page.getByRole('menuitemradio', { name: 'Lora' }).click();

  // With nothing selected the whole box is set in Lora, drawn again, and the caret's field is focused again.
  await expect(toolbar.getByRole('button', { name: 'Font: Lora' })).toBeVisible();
  await expect(field).toBeFocused();
  await expect
    .poll(async () => (await page.locator(PAGE_ONE).screenshot()).equals(drawn))
    .toBe(false);
  await page.screenshot({ path: test.info().outputPath('pdf-text-font.png') });

  await page.keyboard.press('Escape');
  const { text, fonts } = popplerOf(await downloadedPdf(page));
  expect(text).toContain('Two columns under one heading');
  expect(fonts).toMatch(/Lora/);
  expectNoPageErrors(pageErrors);
});
