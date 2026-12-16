import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { columnsPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, pageOwnerHeaders, test } from '../fixtures';
import {
  chooseEditing,
  chooseMode,
  downloadedPdf,
  dropPdf,
  PAGE_ONE,
  pageOneDrawn,
  peerOn,
  sha256,
  withEditing,
} from './pdf-document-pages';

// Typing (docs/specs/035-pdf-documents/editing-text.md "Typing", "Together", "In the file"): a press in a box places a
// caret; typing reflows the box within its width, drawn by the engine into the page; Escape leaves the box. The edit
// is shared live, drawn for another person too, written into the downloaded file, and one step of Undo takes it back.

const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? '/api';

/** The text a PDF's first page holds, as poppler reads it. */
function textOf(bytes: Uint8Array): string {
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-text-typing-')), 'typed.pdf');
  writeFileSync(file, bytes);
  return execFileSync('pdftotext', ['-f', '1', '-l', '1', file, '-'], { encoding: 'utf8' });
}

const BOXES = `${PAGE_ONE} [data-pdf-text-box]`;
const FIELD = `${PAGE_ONE} [data-pdf-text-field]`;
const CARET = `${PAGE_ONE} [data-pdf-text-caret]`;

test('typing in a text box reflows it, draws it for everyone and writes it into the file', async ({
  page,
  browser,
  baseURL,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const bytes = await columnsPdf();
  await dropPdf(page, 'Two columns.pdf', bytes);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  // A second person, through an edit link, has the document open in Reviewing.
  const id = new URL(page.url()).pathname.split('/')[2]!;
  const headers = await pageOwnerHeaders(page, { Origin: new URL(baseURL!).origin });
  const share = await page.request.post(`${apiBase}/documents/${id}/share`, {
    headers,
    data: { role: 'edit' },
  });
  const code = ((await share.json()) as { link: { code: string } }).link.code;
  const peer = await peerOn(browser, baseURL!, code);
  await pageOneDrawn(peer);
  const peerBefore = await peer.locator(PAGE_ONE).screenshot();
  // The page as Reviewing shows it, before anything is typed.
  const reviewingBefore = await page.locator(PAGE_ONE).screenshot();
  await chooseEditing(page);
  const heading = page.locator(BOXES).first();
  await expect(heading).toHaveAttribute('role', 'textbox');
  const before = (await heading.boundingBox())!;
  const drawnBefore = await page.locator(PAGE_ONE).screenshot();

  // A press near the heading's end places the caret there.
  await heading.click({ position: { x: before.width - 2, y: before.height / 2 } });
  const field = page.locator(FIELD);
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('Two columns under one heading across them both');
  await expect(page.locator(CARET)).toHaveAttribute('data-pdf-text-caret', '46');

  // Typing past the box's width breaks it onto a second line: the box grows at its bottom edge.
  await page.keyboard.type(', and a third one that runs on');
  await expect(page.locator(CARET)).toHaveAttribute('data-pdf-text-caret', '76');
  await expect
    .poll(async () => (await heading.boundingBox())!.height)
    .toBeGreaterThan(before.height * 1.6);
  await expect
    .poll(async () => (await page.locator(PAGE_ONE).screenshot()).equals(drawnBefore))
    .toBe(false);
  await page.screenshot({ path: test.info().outputPath('pdf-text-typing.png') });

  // Home goes to the start of the caret's line as drawn; Escape leaves the box.
  await page.keyboard.press('Home');
  await expect(page.locator(CARET)).not.toHaveAttribute('data-pdf-text-caret', '76');
  await page.keyboard.press('Escape');
  await expect(page.locator(CARET)).toHaveCount(0);
  await expect(heading).toBeFocused();

  // The other person's page is drawn as typed.
  await expect
    .poll(async () => (await peer.locator(PAGE_ONE).screenshot()).equals(peerBefore), {
      timeout: 30_000,
    })
    .toBe(false);
  await peer.screenshot({ path: test.info().outputPath('pdf-text-typing-peer.png') });

  // Leaving Editing shows the page as typed; the downloaded file holds the words, rewritten.
  await chooseMode(page, 'Reviewing');
  await expect(page.locator('[data-pdf-text-boxes]')).toHaveCount(0);
  expect((await page.locator(PAGE_ONE).screenshot()).equals(reviewingBefore)).toBe(false);
  const typed = await downloadedPdf(page);
  expect(sha256(typed)).not.toBe(sha256(bytes));
  expect(textOf(typed).replace(/\s+/g, ' ')).toContain('and a third one that runs on');

  // One step of Undo takes the edit back, for both: the file is the stored file again.
  await page.keyboard.press('ControlOrMeta+z');
  await expect
    .poll(async () => (await page.locator(PAGE_ONE).screenshot()).equals(reviewingBefore))
    .toBe(true);
  await expect
    .poll(async () => (await peer.locator(PAGE_ONE).screenshot()).equals(peerBefore), {
      timeout: 30_000,
    })
    .toBe(true);
  expect(sha256(await downloadedPdf(page))).toBe(sha256(bytes));
  expectNoPageErrors(pageErrors);
});
