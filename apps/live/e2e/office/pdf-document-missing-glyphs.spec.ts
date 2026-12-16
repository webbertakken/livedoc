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
