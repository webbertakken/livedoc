import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { columnsPdf, lockedFontPdf, TYPE3_TEXT, type3Pdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import {
  chooseEditing,
  downloadedPdf,
  dropPdf,
  PAGE_ONE,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// Missing glyphs (docs/specs/035-pdf-documents/editing-text.md "Missing glyphs"): a character the file's Helvetica
// has no glyph for is set in its stand-in Arimo, LiveDoc's own face; the notice is shown once as a message and is the
// box's description while it holds the caret; the downloaded file holds the character, its face embedded.

const NOTICE = 'Some characters use Arimo, because Helvetica in this file has no glyph for them.';

/** The text a PDF's first page holds, and the fonts it embeds, as poppler reads them. */
function popplerOf(bytes: Uint8Array): { text: string; fonts: string } {
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-missing-glyphs-')), 'typed.pdf');
  writeFileSync(file, bytes);
  return {
    text: execFileSync('pdftotext', ['-f', '1', '-l', '1', file, '-'], { encoding: 'utf8' }),
    fonts: execFileSync('pdffonts', [file], { encoding: 'utf8' }),
  };
}

test('a character the file’s font lacks is set in Arimo, said once and written into the file', async ({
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

  const heading = page.locator(`${PAGE_ONE} [data-pdf-text-box]`).first();
  const box = (await heading.boundingBox())!;
  await heading.click({ position: { x: box.width - 2, y: box.height / 2 } });
  const field = page.locator(`${PAGE_ONE} [data-pdf-text-field]`);
  await expect(field).toBeFocused();
  await expect(field).not.toHaveAttribute('aria-description', /Arimo/);

  // ő is not in Helvetica's WinAnsi glyphs: the notice is shown and describes the box.
  await page.keyboard.type(' ő');
  await expect(page.getByText(NOTICE)).toHaveCount(1);
  await expect(field).toHaveAttribute('aria-description', NOTICE);
  await page.screenshot({ path: test.info().outputPath('pdf-missing-glyphs.png') });

  // A second such character says nothing new.
  await page.keyboard.type('ő');
  await expect(field).toHaveValue('Two columns under one heading across them both őő');
  await expect(page.getByText(NOTICE)).toHaveCount(1);

  await page.keyboard.press('Escape');
  const { text, fonts } = popplerOf(await downloadedPdf(page));
  expect(text.replace(/\s+/g, ' ')).toContain('both őő');
  expect(fonts).toMatch(/Arimo/);
  expectNoPageErrors(pageErrors);
});

// A font whose licence flags forbid editing (editing-text.md "Missing glyphs"): the box's text is set in the document
// fonts' face of its family, the notice says why, and the file is written without the locked font in that box.
/** The object numbers of the fonts named Lora-Regular, as pdffonts lists them. */
const regularObjects = (fonts: string): string[] =>
  [...fonts.matchAll(/^Lora-Regular\s.*?\s(\d+)\s+\d+\s*$/gm)].map((match) => match[1]!);

test('a box in a font its licence locks is set in a document font, saying why', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const stored = await lockedFontPdf();
  await dropPdf(page, 'Locked font.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  const line = page.locator(`${PAGE_ONE} [data-pdf-text-box]`).first();
  const box = (await line.boundingBox())!;
  await line.click({ position: { x: box.width - 2, y: box.height / 2 } });
  const field = page.locator(`${PAGE_ONE} [data-pdf-text-field]`);
  await expect(field).toBeFocused();

  await page.keyboard.type('!');
  const notice =
    'This text uses Lora, because the licence of Lora in this file does not allow editing.';
  await expect(page.getByText(notice)).toHaveCount(1);
  await expect(field).toHaveAttribute('aria-description', notice);
  await page.screenshot({ path: test.info().outputPath('pdf-locked-font.png') });

  await page.keyboard.press('Escape');
  const { text, fonts } = popplerOf(await downloadedPdf(page));
  expect(text.replace(/\s+/g, ' ')).toContain('A line its licence locks!');
  // LiveDoc's Lora, a font object of its own, in place of the file's locked Lora, which nothing sets any more.
  expect(regularObjects(fonts)).toHaveLength(1);
  expect(regularObjects(fonts)).not.toEqual(regularObjects(popplerOf(stored).fonts));
  expectNoPageErrors(pageErrors);
});

// A Type 3 font (editing-text.md "Missing glyphs"): its box is replaced only when asked first; Cancel leaves it as
// written, Replace sets all of it in the Default font and opens it, and the file holds it in that font.
test('a box of Type 3 text is replaced in the Default font only when asked first', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Type 3.pdf', type3Pdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  const line = page.locator(`${PAGE_ONE} [data-pdf-text-box]`).first();
  const box = (await line.boundingBox())!;
  const field = page.locator(`${PAGE_ONE} [data-pdf-text-field]`);
  const question = page.getByRole('dialog', { name: "Replace this text's font?" });

  await line.click({ position: { x: box.width - 2, y: box.height / 2 } });
  await expect(question).toContainText('Replacing sets this text in Arimo');
  await page.screenshot({ path: test.info().outputPath('pdf-type3-question.png') });
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toHaveCount(0);
  await expect(field).not.toBeFocused();

  await line.click({ position: { x: box.width - 2, y: box.height / 2 } });
  await question.getByRole('button', { name: 'Replace' }).click();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(TYPE3_TEXT);
  await page.keyboard.press('End');
  await page.keyboard.type('!');

  await page.keyboard.press('Escape');
  const { text, fonts } = popplerOf(await downloadedPdf(page));
  expect(text).toContain(`${TYPE3_TEXT}!`);
  expect(fonts).toMatch(/Arimo/);
  expect(fonts).not.toMatch(/Type 3/);
  expectNoPageErrors(pageErrors);
});
