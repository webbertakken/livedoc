import { readFileSync } from 'node:fs';
import { createPdfEngine } from '@livedoc/pdf-documents/engine';
import { readerWasm, scannedPdf } from '@livedoc/pdf-documents/testing';
import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { chooseEditing, dropPdf, pageOneDrawn, withEditing } from './pdf-document-pages';

// Text recognition (docs/specs/035-pdf-documents/scans.md "Knowing a scanned page", "Recognising", "What recognition
// gives"): a scan says so in the notice bar; Recognise text reads it in the browser, the engine and English's data
// fetched from LiveDoc's own origin; its words are then found, and the page shows them selected like any text.
// "Writing it into the file": Download > PDF asks first, and includes them only where ticked; Tools > Include
// recognised text writes them into the stored file, after which a download holds them unasked.

const WORDS = ['Quarterly', 'invoice', 'ledger'];

/** The text of a downloaded PDF's first page, read by the engine. */
async function downloadedText(page: Page, include: boolean): Promise<string> {
  await (await officeMenuItem(page, ['File', 'Download', 'PDF'])).click();
  const dialog = page.getByRole('dialog', { name: 'Download PDF' });
  await expect(dialog).toContainText("This PDF's recognised text is in LiveDoc only.");
  const box = dialog.getByRole('checkbox', { name: 'Include recognised text' });
  await expect(box).not.toBeChecked();
  if (include) {
    await box.check();
    await dialog.screenshot({ path: test.info().outputPath('pdf-download-recognised-dark.png') });
  }
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Download' }).click(),
  ]);
  return textOf(new Uint8Array(readFileSync(await download.path())));
}

/** The text of a download made without asking; empty while it still asks, which is then cancelled. */
async function unaskedText(page: Page): Promise<string> {
  await (await officeMenuItem(page, ['File', 'Download', 'PDF'])).click();
  const asked = page.getByRole('dialog', { name: 'Download PDF' });
  const download = page.waitForEvent('download', { timeout: 10_000 });
  const first = await Promise.race([download, asked.waitFor({ timeout: 10_000 }).then(() => null)]);
  if (!first) {
    await asked.getByRole('button', { name: 'Cancel' }).click();
    await download.catch(() => null);
    return '';
  }
  return textOf(new Uint8Array(readFileSync(await first.path())));
}

/** The text of a PDF's first page, read by the engine. */
async function textOf(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const engine = await createPdfEngine({ wasm: readerWasm() });
  expect((await engine.open(bytes)).ok).toBe(true);
  const text = (await engine.pageText(0))?.text ?? '';
  await engine.close();
  return text;
}

/** A Letter page of black words on white, at 150 dots an inch, as a PNG drawn by the browser. */
async function scanPicture(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate((words) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1275;
    canvas.height = 1650;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#000';
    context.font = '56px serif';
    context.fillText(words.join(' '), 150, 250);
    context.fillText('Paid in full on delivery', 150, 350);
    // A smudged word, read with low confidence, for Review recognised text.
    // Words broken by white stripes and a word of mixed scripts, read with low confidence, for Review recognised text.
    context.font = '48px serif';
    context.fillText('Striped', 150, 470);
    context.fillStyle = '#fff';
    for (let y = 430; y < 480; y += 5) context.fillRect(150, y, 400, 3);
    context.fillStyle = '#000';
    context.fillText('Ѯ§ǂ¶Ж', 150, 560);
    return canvas.toDataURL('image/png').split(',')[1]!;
  }, WORDS);
  return Buffer.from(base64, 'base64');
}

test('a scanned PDF’s text is recognised in the browser, then found', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  await dropPdf(page, 'Scanned invoice.pdf', await scannedPdf([await scanPicture(page)]));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  const notice = page.getByRole('status').filter({ hasText: 'These pages are scans.' });
  await expect(notice).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: test.info().outputPath('pdf-scans-notice-dark.png') });
  // Before: the tree says the page waits, and Find says it was not searched.
  await expect(
    page.getByText('Page 1, a scanned page with no text. Recognise text to read it.'),
  ).toHaveCount(1);
  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('ControlOrMeta+f');
  const finding = page.getByRole('search', { name: 'Find in this PDF' });
  await finding.getByRole('searchbox', { name: 'Find' }).fill('invoice');
  await expect(finding).toContainText("1 page is a scan and wasn't searched.");
  await finding.screenshot({ path: test.info().outputPath('pdf-find-unsearched-dark.png') });
  await page.keyboard.press('Escape');
  await notice.getByRole('button', { name: 'Recognise text' }).click();
  const dialog = page.getByRole('dialog', { name: 'Recognise text' });
  await expect(dialog.getByRole('checkbox', { name: 'English' })).toBeChecked();
  await dialog.screenshot({ path: test.info().outputPath('pdf-recognise-dialog-dark.png') });
  // What recognition asks for, from here on.
  asked.length = 0;
  await dialog.getByRole('button', { name: 'Recognise' }).click();

  const progress = page.locator('[data-region="notice"]', { hasText: 'Recognising text' });
  await expect(progress.locator('p')).toHaveText('Recognising text: page 1 of 1');
  await expect(progress).toHaveCount(0, { timeout: 120_000 });
  await expect(notice).toHaveCount(0);
  // Recognition asked nothing of anyone but LiveDoc's own origin.
  const origin = new URL(page.url()).origin;
  expect(asked.filter((url) => url.startsWith('http') && !url.startsWith(origin))).toEqual([]);
  expect(asked.some((url) => /tesseract-core(-simd)?-lstm\.[\w-]+\.wasm$/.test(url))).toBe(true);
  expect(asked.some((url) => /eng\.traineddata\.[\w-]+\.gz$/.test(url))).toBe(true);

  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('ControlOrMeta+f');
  const search = page.getByRole('search', { name: 'Find in this PDF' });
  await search.getByRole('searchbox', { name: 'Find' }).fill('invoice');
  await expect(search.getByRole('status')).toHaveText('1 of 1');
  await expect(search).not.toContainText('searched');
  await expect(page.getByRole('group', { name: 'Recognised text' })).toContainText('invoice');
  await page.screenshot({ path: test.info().outputPath('pdf-recognised-found-dark.png') });
  await page.keyboard.press('Escape');

  // "Reviewing recognised text": the smudged word offered, corrected, then found as corrected.
  await (await officeMenuItem(page, ['Tools', 'Review recognised text'])).click();
  const review = page.getByRole('dialog', { name: 'Review recognised text' });
  await expect(review.getByRole('status')).toHaveText(/^Word 1 of \d+, page 1$/);
  await expect(review.getByRole('img', { name: 'The word as scanned' })).toBeVisible();
  await review.screenshot({ path: test.info().outputPath('pdf-review-recognised-dark.png') });
  await review.getByRole('textbox', { name: 'Read as' }).fill('Corrected');
  await page.keyboard.press('Enter');
  while (await review.getByRole('button', { name: 'Skip' }).isVisible())
    await review.getByRole('button', { name: 'Skip' }).click();
  await expect(review).toContainText('Every word has been reviewed.');
  await review.getByRole('button', { name: 'Done' }).click();
  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('ControlOrMeta+f');
  await search.getByRole('searchbox', { name: 'Find' }).fill('Corrected');
  await expect(search.getByRole('status')).toHaveText('1 of 1');
  await page.keyboard.press('Escape');

  expect(await downloadedText(page, false)).not.toContain('invoice');
  expect(await downloadedText(page, true)).toContain('invoice');

  await chooseEditing(page);
  await (await officeMenuItem(page, ['Tools', 'Include recognised text'])).click();
  const include = page.getByRole('dialog', { name: 'Include recognised text' });
  await expect(include).toContainText("Undo can't take this back.");
  await include.screenshot({ path: test.info().outputPath('pdf-include-recognised-dark.png') });
  await include.getByRole('button', { name: 'Include' }).click();
  await expect(include).toBeHidden({ timeout: 30_000 });
  // The stored file holds them now: nothing is left to ask about, and the page has its own text.
  await expect.poll(async () => unaskedText(page), { timeout: 30_000 }).toContain('invoice');
  await expect(notice).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});
