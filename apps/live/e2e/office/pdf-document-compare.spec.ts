import { readFileSync } from 'node:fs';
import { createPdfEngine } from '@livedoc/pdf-documents/engine';
import {
  comparePdfs,
  readerWasm,
  signedThenMarkedPdf,
  textPdf,
} from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, mintSignedGuest, test } from '../fixtures';
import { asGuest } from '../home-seed';
import { officeMenuItem } from './office-menus';
import { dropPdf, pageOneDrawn } from './pdf-document-pages';

// Tools > Compare (docs/specs/035-pdf-documents/document-tools.md "Comparing", "The compare view"): a PDF file chosen
// is compared with this PDF now; the view shows both side by side, pages matched past an inserted one, the word
// replaced tinted on both sides, the summary, the list, and Next stepping to a difference; Close ends it.

test('Tools > Compare shows what differs between a PDF file and this PDF now', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const { before, after } = await comparePdfs();
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Contract.pdf', after);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  await (await officeMenuItem(page, ['Tools', 'Compare'])).click();
  const dialog = page.getByRole('dialog', { name: 'Compare' });
  await expect(dialog).toContainText('Compare this PDF with');
  await page.screenshot({ path: test.info().outputPath('pdf-compare-dialog.png') });
  await dialog.getByLabel('A PDF file…').setInputFiles({
    name: 'Contract v1.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(before),
  });

  const view = page.locator('[data-pdf-compare]');
  await expect(view).toBeVisible({ timeout: 30_000 });
  await expect(view).toContainText('Contract v1.pdf with this PDF now');
  await expect(view.locator('[data-pdf-compare-summary]')).toHaveText(
    '1 replaced · 1 page added · 1 picture changed · 1 mark added',
  );
  const list = view.getByRole('navigation', { name: 'Differences' });
  await expect(list.getByRole('button')).toHaveText([
    'Page 1: ‘thirty’ replaced by ‘sixty’',
    'Page 2 added',
    'Page 4: picture changed',
    'Page 4: square added',
  ]);
  // Rows: three matched pages and the one added, beside an empty place saying so.
  await expect(view.locator('[data-pdf-compare-row]')).toHaveCount(4);
  await expect(view.locator('[data-pdf-compare-row="added"]')).toContainText('Page added');
  // The word replaced, tinted on both sides once the pages are drawn.
  const words = (side: string) =>
    view.locator(`[data-pdf-compare-tint="${side}"][data-pdf-compare-tint-of="words"]`);
  await expect(words('left')).toHaveCount(1, { timeout: 30_000 });
  await expect(words('right')).toHaveCount(1);

  await view.getByRole('button', { name: 'Next' }).click();
  await expect(list.getByRole('button', { name: /replaced/ })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect(view.locator('[data-pdf-compare-current]')).toHaveCount(2);
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('pdf-compare-view.png') });

  // The picture and the mark, outlined once their pages are drawn.
  await list.getByRole('button', { name: 'Page 4: square added' }).click();
  const objects = (side: string) =>
    view.locator(`[data-pdf-compare-tint="${side}"][data-pdf-compare-tint-of="object"]`);
  await expect(objects('right')).toHaveCount(2, { timeout: 30_000 });
  await expect(objects('left')).toHaveCount(1);
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('pdf-compare-objects.png') });

  // "The report": the summary and the list first, then a sheet for each row holding a difference.
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 60_000 }),
    view.getByRole('button', { name: 'Download report' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('Contract compared.pdf');
  const engine = await createPdfEngine({ wasm: readerWasm() });
  const report = await engine.open(new Uint8Array(readFileSync(await download.path())));
  if (!report.ok) throw new Error('the report did not open');
  expect(report.pages).toHaveLength(4);
  const first = (await engine.pageText(0))!.text.replace(/\s+/g, ' ');
  expect(first).toContain('Compare report');
  expect(first).toContain('Page 1: ‘thirty’ replaced by ‘sixty’');
  expect((await engine.outline()).items.map((item) => item.title)).toEqual([
    'Differences',
    'Page 1',
    'Page 2',
    'Page 4',
  ]);
  await engine.close();
  await view.getByRole('button', { name: 'Close' }).click();
  await expect(view).toBeHidden();

  // "Options": Ignore marks, remembered, compares no marks.
  await (await officeMenuItem(page, ['Tools', 'Compare'])).click();
  await dialog.getByRole('checkbox', { name: 'Ignore marks' }).check();
  await dialog.getByLabel('A PDF file…').setInputFiles({
    name: 'Contract v1.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(before),
  });
  await expect(view.locator('[data-pdf-compare-summary]')).toHaveText(
    '1 replaced · 1 page added · 1 picture changed',
    { timeout: 30_000 },
  );
  await view.getByRole('button', { name: 'Close' }).click();
  await (await officeMenuItem(page, ['Tools', 'Compare'])).click();
  await expect(dialog.getByRole('checkbox', { name: 'Ignore marks' })).toBeChecked();
  expectNoPageErrors(pageErrors);
});

// "Choosing what to compare": A PDF document… lists the person's documents, this one left out, and compares the PDF
// chosen as written.
test('Tools > Compare compares this PDF with another PDF document', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await asGuest(page, await mintSignedGuest(page.request));
  const { before, after } = await comparePdfs();
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Contract v1.pdf', before, { byAddress: true });
  await pageOneDrawn(page);
  await page.goto('/explorer/all');
  await dropPdf(page, 'Contract.pdf', after, { byAddress: true });
  await pageOneDrawn(page);

  await (await officeMenuItem(page, ['Tools', 'Compare'])).click();
  await page
    .getByRole('dialog', { name: 'Compare' })
    .getByRole('button', { name: 'A PDF document…' })
    .click();
  const chooser = page.getByRole('dialog', { name: 'Compare with a PDF document' });
  await expect(chooser.getByRole('button', { name: /Contract v1/ })).toBeVisible({
    timeout: 30_000,
  });
  await page.screenshot({ path: test.info().outputPath('pdf-compare-document.png') });
  await chooser.getByRole('button', { name: /Contract v1/ }).click();

  const view = page.locator('[data-pdf-compare]');
  await expect(view).toBeVisible({ timeout: 30_000 });
  await expect(view).toContainText('Contract v1 with this PDF now');
  await expect(view.locator('[data-pdf-compare-summary]')).toHaveText(
    '1 replaced · 1 page added · 1 picture changed · 1 mark added',
  );
  await view.getByRole('button', { name: 'Close' }).click();
  await expect(view).toBeHidden();
  expectNoPageErrors(pageErrors);
});

// signing.md "The signatures panel": Compare with now compares the signed version with this PDF now; a mark added
// after signing is a mark added, and no text changed.
test('Compare with now compares a signed version with this PDF now', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Signed then marked.pdf', await signedThenMarkedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await page.getByRole('button', { name: 'Signed, changed since: open Signatures' }).click();
  const row = page
    .getByRole('list', { name: 'Signatures' })
    .locator('li[data-pdf-signature]')
    .first();
  await row.getByRole('button', { name: 'Compare with now' }).click();

  const view = page.locator('[data-pdf-compare]');
  await expect(view).toBeVisible({ timeout: 30_000 });
  await expect(view).toContainText(/Signed by .+ with this PDF now/);
  await expect(view.locator('[data-pdf-compare-summary]')).toHaveText('1 mark added');
  await expect(
    view.getByRole('navigation', { name: 'Differences' }).getByRole('button'),
  ).toHaveText([/^Page 1: \w+ added$/]);
  await page.keyboard.press('Escape');
  await expect(view).toBeHidden();
  expectNoPageErrors(pageErrors);
});

// "Options": two PDFs too different to match page by page are said so, with Compare text only beside it, which
// compares the two texts as one, page 1 beside page 1, a page past the other side's last beside "No page".
test('Compare text only compares two PDFs too different to match page by page', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const { after } = await comparePdfs();
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Notes.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  await (await officeMenuItem(page, ['Tools', 'Compare'])).click();
  const dialog = page.getByRole('dialog', { name: 'Compare' });
  await dialog.getByLabel('A PDF file…').setInputFiles({
    name: 'Contract.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(after),
  });
  await expect(dialog.getByRole('alert')).toHaveText(
    'These PDFs share too little to compare page by page.',
    { timeout: 30_000 },
  );
  await page.screenshot({ path: test.info().outputPath('pdf-compare-too-different.png') });
  await dialog.getByRole('button', { name: 'Compare text only' }).click();

  const view = page.locator('[data-pdf-compare]');
  await expect(view).toBeVisible({ timeout: 30_000 });
  await expect(view.locator('[data-pdf-compare-summary]')).toHaveText(/^Text only · \d+ replaced/);
  await expect(view.locator('[data-pdf-compare-row]')).toHaveCount(4);
  await expect(view.locator('[data-pdf-compare-row="removed"]').first()).toContainText('No page');
  const list = view.getByRole('navigation', { name: 'Differences' });
  await expect(list.getByRole('button').first()).toHaveText(/^Page 1: /);
  await view.getByRole('button', { name: 'Next' }).click();
  await expect(view.locator('[data-pdf-compare-current]').first()).toBeVisible({
    timeout: 30_000,
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('pdf-compare-text-only.png') });
  await view.getByRole('button', { name: 'Close' }).click();
  await expect(view).toBeHidden();
  expectNoPageErrors(pageErrors);
});
