import { readFile } from 'node:fs/promises';
import {
  fieldValueOf,
  fillablePdf,
  pageTextsOf,
  reviewedPdf,
  textPdf,
} from '@livedoc/pdf-documents/testing';
import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { dropPdf, pageOneDrawn } from './pdf-document-pages';

// files-print-and-sync.md "Printing": Print and ⌘P open LiveDoc's small dialog; the browser is handed the file cut
// to the pages chosen, in a frame out of sight; a browser that shows no PDF is handed the pages as pictures.

type Kept = { frames: string[]; files: { url: string; type: string }[] };

// What the print frames were handed, kept: a headless browser's print returns at once, so a frame and its files are
// gone before a test could look. `showsPdf`: what the browser says of `navigator.pdfViewerEnabled`.
async function watchPrints(page: Page, showsPdf: boolean) {
  await page.addInitScript((shows) => {
    Object.defineProperty(Navigator.prototype, 'pdfViewerEnabled', { get: () => shows });
    const kept: Kept = { frames: [], files: [] };
    Object.assign(window, { __prints: kept });
    const make = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (made) => {
      const url = make(made);
      if (made instanceof Blob) kept.files.push({ url, type: made.type });
      return url;
    };
    URL.revokeObjectURL = () => {};
    new MutationObserver((changes) => {
      for (const change of changes)
        for (const node of change.addedNodes)
          if (node instanceof HTMLIFrameElement && node.dataset.pdfPrintFrame)
            kept.frames.push(node.dataset.pdfPrintFrame);
    }).observe(document, { childList: true, subtree: true });
  }, showsPdf);
}

const printsOf = (page: Page) =>
  page.evaluate(() => (window as unknown as { __prints: Kept }).__prints);

async function opened(page: Page, showsPdf: boolean, file?: Uint8Array) {
  await watchPrints(page, showsPdf);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Minutes.pdf', file ?? (await textPdf(3)));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
}

async function printFromToolbar(
  page: Page,
  pick: (dialog: ReturnType<Page['getByRole']>) => Promise<void>,
) {
  await page
    .getByRole('toolbar', { name: 'Toolbar' })
    .getByRole('button', { name: 'Print' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Print' });
  await pick(dialog);
  await dialog.getByRole('button', { name: 'Print' }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await printsOf(page)).frames).toHaveLength(1);
  return printsOf(page);
}

test('Print hands the browser the pages chosen, cut from the file', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await opened(page, true);

  // ⌘P opens LiveDoc's dialog, never the browser's print of the page; Escape closes it.
  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('ControlOrMeta+p');
  const dialog = page.getByRole('dialog', { name: 'Print' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  const prints = await printFromToolbar(page, async (asked) => {
    await asked.getByRole('radio', { name: 'Pages' }).check();
    await asked.getByRole('textbox', { name: 'Pages to print' }).fill('3, 2');
    await page.screenshot({ path: test.info().outputPath('pdf-print-dialog.png') });
  });
  expect(prints.frames).toEqual(['pdf']);
  const file = prints.files.find((made) => made.type === 'application/pdf')!;
  const bytes = await page.evaluate(
    async (url) => [...new Uint8Array(await (await fetch(url)).arrayBuffer())],
    file.url,
  );
  expect(await pageTextsOf(Uint8Array.from(bytes))).toEqual([
    expect.stringContaining('Page 2'),
    expect.stringContaining('Page 3'),
  ]);
  expectNoPageErrors(pageErrors);
});

// files-print-and-sync.md "Printing": Fields, with their values or Blank, where the PDF has fields; Blank empties
// every fillable field of the print alone.
test('Print hands the browser a form blank, its fields emptied, the document keeping its values', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await opened(page, true, fillablePdf());
  const name = page.locator('[data-pdf-page="1"] [data-pdf-field="name"]');
  await name.click();
  await name.fill('Ada Lovelace');
  await name.press('Enter');
  const prints = await printFromToolbar(page, async (asked) => {
    await expect(asked.getByRole('radio', { name: 'With their values' })).toBeChecked();
    await asked.getByRole('radio', { name: 'Blank' }).check();
    await page.screenshot({ path: test.info().outputPath('pdf-print-blank-dialog.png') });
  });
  const file = prints.files.find((made) => made.type === 'application/pdf')!;
  const bytes = await page.evaluate(
    async (url) => [...new Uint8Array(await (await fetch(url)).arrayBuffer())],
    file.url,
  );
  expect(await fieldValueOf(Uint8Array.from(bytes), 'name')).toBe('');
  await expect(name).toHaveValue('Ada Lovelace');
  expectNoPageErrors(pageErrors);
});

test('Print hands a browser that shows no PDF the page as a picture at the print resolution', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await opened(page, false);
  const prints = await printFromToolbar(page, async (asked) => {
    await asked.getByRole('radio', { name: 'Current page' }).check();
  });
  expect(prints.frames).toEqual(['pictures']);
  const pictures = prints.files.filter((made) => made.type === 'image/jpeg');
  expect(pictures).toHaveLength(1);
  // 612 points at 150 dots an inch.
  const width = await page.evaluate(
    async (url) => (await createImageBitmap(await (await fetch(url)).blob())).width,
    pictures[0]!.url,
  );
  expect(width).toBe(Math.round((612 * 150) / 72));
  expectNoPageErrors(pageErrors);
});

// comments.md "Summary", "The comments panel"; files-print-and-sync.md "Downloading", "Printing": the threads by page,
// downloaded as text from the panel's menu and as a PDF from File > Download, and printed after the pages.
test('a comments summary is downloaded as text and as a PDF, and printed after the pages', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await watchPrints(page, true);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Reviewed.pdf', await reviewedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await page.locator('[data-pdf-pages]').first().focus();
  await page.keyboard.press('Control+Alt+Shift+KeyA');
  const panel = page.getByRole('complementary', { name: 'Comments' });
  const more = panel.getByRole('button', { name: 'More comment actions' });

  // The panel's menu: the listed threads' summary as text, by page, each comment under its author.
  await more.click();
  await page.screenshot({ path: test.info().outputPath('pdf-comments-summary-menu.png') });
  const [text] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Download a summary as text' }).click(),
  ]);
  expect(text.suggestedFilename()).toMatch(/ comments\.txt$/);
  const written = await readFile(await text.path(), 'utf8');
  expect(written).toMatch(/^Comments on .+\n4 comment threads\n/);
  expect(written).toContain('\nPage 1\n');
  expect(written).toContain('\nPage 2\n');
  expect(written).toContain('Kim (from the file)');
  expect(written).toContain('    About the box');

  // File > Download: every thread as a PDF of its own.
  const item = await officeMenuItem(page, ['File', 'Download', 'Comments summary as PDF']);
  const [pdf] = await Promise.all([page.waitForEvent('download'), item.click()]);
  expect(pdf.suggestedFilename()).toMatch(/ comments\.pdf$/);
  const pdfBytes = await readFile(await pdf.path());
  const summaryTexts = await pageTextsOf(new Uint8Array(pdfBytes));
  expect(summaryTexts[0]).toContain('4 comment threads');

  // Print with comments: Print with the summary chosen; the summary's pages follow the PDF's two.
  await more.click();
  await page.getByRole('menuitem', { name: 'Print with comments' }).click();
  const dialog = page.getByRole('dialog', { name: 'Print' });
  await expect(
    dialog.getByRole('radio', { name: 'Document, marks and a comments summary' }),
  ).toBeChecked();
  await page.screenshot({ path: test.info().outputPath('pdf-comments-summary-print.png') });
  await dialog.getByRole('button', { name: 'Print' }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await printsOf(page)).frames).toEqual(['pdf']);
  // The last PDF made is the print's: the summary downloaded before it was one too.
  const file = (await printsOf(page)).files
    .filter((made) => made.type === 'application/pdf')
    .at(-1)!;
  const bytes = await page.evaluate(
    async (url) => [...new Uint8Array(await (await fetch(url)).arrayBuffer())],
    file.url,
  );
  const printed = await pageTextsOf(Uint8Array.from(bytes));
  expect(printed.length).toBeGreaterThan(2);
  expect(printed[2]).toContain('4 comment threads');
  expectNoPageErrors(pageErrors);
});
