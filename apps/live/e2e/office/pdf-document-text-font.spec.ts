import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { columnsPdf, pageFontsPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import {
  chooseEditing,
  downloadedPdf,
  dropPdf,
  PAGE_ONE,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';
import { officeMenuItem } from './office-menus';

// The Font control (docs/specs/035-pdf-documents/editing-text.md "Formatting"): with the caret in a text box, the
// toolbar's Font is the file's font until a document font is chosen; its menu lists the file's font first, then the
// page's other fonts with their glyphs, then the document fonts; a chosen family is drawn by the engine and embedded
// in the downloaded file as a subset, and a page's font is written with that font, embedded once.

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

test('a text box set in another of its page’s fonts, listed with its glyphs and written with that font', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const stored = await pageFontsPdf();
  const embedded = (popplerOf(stored).fonts.match(/Lora/g) ?? []).length;
  await dropPdf(page, 'Page fonts.pdf', stored);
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

  // Helvetica, which the file does not embed, then the page's Lora with its fullest face's glyphs.
  await toolbar.getByRole('button', { name: 'Font: Helvetica' }).click();
  const items = page.getByRole('menuitemradio');
  await expect(items.nth(0)).toHaveAccessibleName('Helvetica');
  await expect(items.nth(1)).toHaveAccessibleName('Lora');
  await expect(items.nth(1)).toHaveAccessibleDescription('21 glyphs');
  await page.screenshot({ path: test.info().outputPath('pdf-page-fonts.png') });
  await items.nth(1).click();

  await expect(toolbar.getByRole('button', { name: 'Font: Lora' })).toBeVisible();
  await expect
    .poll(async () => (await page.locator(PAGE_ONE).screenshot()).equals(drawn))
    .toBe(false);

  // Written with the page's own Lora: no font is embedded anew.
  await page.keyboard.press('Escape');
  const { text, fonts } = popplerOf(await downloadedPdf(page));
  expect(text).toContain('A heading in Helvetica');
  expect((fonts.match(/Lora/g) ?? []).length).toBe(embedded);
  expectNoPageErrors(pageErrors);
});

// Bold and italic (editing-text.md "Formatting"): the family's own face, the page's where it holds it, else the
// document fonts' face of the family; ⌘B as in a text document.
test('a text box set bold in its page’s own bold face, and italic in the document fonts’ face', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const stored = await pageFontsPdf();
  const embedded = (popplerOf(stored).fonts.match(/Lora/g) ?? []).length;
  await dropPdf(page, 'Page fonts.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  const toolbar = page.getByRole('toolbar', { name: 'Toolbar' });
  const bold = toolbar.getByRole('button', { name: 'Bold' });

  // The line in Lora: its own face is regular, so Bold is not pressed, and the page holds Lora Bold.
  const line = page.locator(`${PAGE_ONE} [data-pdf-text-box]`).nth(1);
  const box = (await line.boundingBox())!;
  await line.click({ position: { x: 4, y: box.height / 2 } });
  const field = page.locator(`${PAGE_ONE} [data-pdf-text-field]`);
  await expect(field).toBeFocused();
  await expect(toolbar.getByRole('button', { name: 'Font: Lora' })).toBeVisible();
  await expect(bold).toHaveAttribute('aria-pressed', 'false');
  await expect(bold).toBeEnabled();
  const drawn = await page.locator(PAGE_ONE).screenshot();

  await page.keyboard.press('ControlOrMeta+b');
  await expect(bold).toHaveAttribute('aria-pressed', 'true');
  await expect(field).toBeFocused();
  await expect
    .poll(async () => (await page.locator(PAGE_ONE).screenshot()).equals(drawn))
    .toBe(false);
  await page.screenshot({ path: test.info().outputPath('pdf-text-bold.png') });

  // Written with the page's own Lora Bold: no font is embedded anew.
  await page.keyboard.press('Escape');
  const boldFile = popplerOf(await downloadedPdf(page));
  // Bold is wider: the line reflows inside its box.
  expect(boldFile.text).toMatch(/A heading in Helvetica, set in\s+Lora/);
  expect((boldFile.fonts.match(/Lora/g) ?? []).length).toBe(embedded);

  // Italic, which the page lacks, from Format > Text: Lora's of the document fonts, embedded as a subset.
  await line.click({ position: { x: 4, y: box.height / 2 } });
  await expect(field).toBeFocused();
  await (await officeMenuItem(page, ['Format', 'Text', 'Italic'])).click();
  await expect(field).toBeFocused();
  await expect(toolbar.getByRole('button', { name: 'Italic' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.press('Escape');
  const italicFile = popplerOf(await downloadedPdf(page));
  // The bold line now italic too: Lora's bold italic, which the page lacks, embedded once.
  expect(italicFile.fonts).toMatch(/Lora-BoldItalic\s+CID TrueType/);
  expect(popplerOf(stored).fonts).not.toMatch(/Italic/);
  expectNoPageErrors(pageErrors);
});
