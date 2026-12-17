import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { columnsPdf, taggedPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  chooseMode,
  downloadedPdf,
  dropPdf,
  PAGE_ONE,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// Lists and spelling (docs/specs/035-pdf-documents/editing-text.md "Lists", "Typing"): Format > List bullets the
// caret's paragraph, Enter continues the list and ends it from an empty item, ⇥ and ⇧⇥ indent and outdent, and the
// file holds the items as written; the caret's field is checked in the language the file gives its words.

const BOXES = `${PAGE_ONE} [data-pdf-text-box]`;
const FIELD = `${PAGE_ONE} [data-pdf-text-field]`;
const HEADING = 'Two columns under one heading across them both';

/** The text a PDF's first page holds, as poppler reads it. */
function textOf(bytes: Uint8Array): string {
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-text-lists-')), 'listed.pdf');
  writeFileSync(file, bytes);
  return execFileSync('pdftotext', ['-f', '1', '-l', '1', file, '-'], { encoding: 'utf8' });
}

test('a list is bulleted, continued, indented and ended in a text box, and written into the file', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Two columns.pdf', await columnsPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  const heading = page.locator(BOXES).first();
  const box = (await heading.boundingBox())!;
  await heading.click({ position: { x: box.width - 2, y: box.height / 2 } });
  const field = page.locator(FIELD);
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute('spellcheck', 'true');

  // Format > List > Bulleted puts a bullet before the caret's paragraph; the caret stays on its words.
  await (await officeMenuItem(page, ['Format', 'List', 'Bulleted'])).click();
  await expect(field).toHaveValue(`• ${HEADING}`);
  await expect(field).toBeFocused();

  // Enter continues the list; ⇥ indents the new item and ⇧⇥ outdents it.
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Second point');
  await expect(field).toHaveValue(`• ${HEADING}\n• Second point`);
  await page.keyboard.press('Tab');
  await expect(field).toHaveValue(`• ${HEADING}\n\t• Second point`);
  await expect(field).toBeFocused();
  await page.screenshot({ path: test.info().outputPath('pdf-text-list-indented.png') });
  await page.keyboard.press('Shift+Tab');
  await expect(field).toHaveValue(`• ${HEADING}\n• Second point`);

  // Enter in an empty item ends the list; ⇥ outside one leaves the box.
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(field).toHaveValue(`• ${HEADING}\n• Second point\n`);
  await page.keyboard.press('Tab');
  await expect(field).not.toBeFocused();

  await chooseMode(page, 'Reviewing');
  const written = textOf(await downloadedPdf(page)).replace(/\s+/g, ' ');
  expect(written).toContain(`• ${HEADING}`);
  expect(written).toContain('• Second point');
  expectNoPageErrors(pageErrors);
});

test('a text box is checked in the language its element gives, else the file’s own', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Tagged.pdf', taggedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  const field = page.locator(FIELD);
  await page.locator(`${BOXES}[aria-label="Ada, page 1"]`).click();
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute('lang', 'de-DE');
  await page.keyboard.press('Escape');
  await page.locator(`${BOXES}[aria-label="Annual report, page 1"]`).click();
  await expect(field).toHaveAttribute('lang', 'en-GB');
  expectNoPageErrors(pageErrors);
});
