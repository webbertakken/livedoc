import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { createPdfEngine } from '@livedoc/pdf-documents/engine';
import { readerWasm } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { ByteBudget, listZip, readZipEntry } from '@livedoc/office-packages';

// Print and Download › PDF (plan 0020 Phase 13; docs/specs/029-sheets/files-and-print.md "Print", "Download",
// D594-D596): Ctrl+P opens the print settings view, never the browser's print of the page; Next hands the browser one
// PDF in a frame out of sight and keeps an Editor's settings on the sheet; Export downloads the same PDF, its text the
// cells' own.

const READY = '[data-spreadsheet-surface="ready"]';
const VIEW = 'Print settings';

type Kept = { frames: string[] };

// What the print frames were handed: a headless browser's print returns at once, so the frame goes before a test
// could look (pdf-document-print.spec.ts). The browser says it shows a PDF, so the PDF itself is handed over.
async function watchPrints(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'pdfViewerEnabled', { get: () => true });
    const kept: Kept = { frames: [] };
    Object.assign(window, { __prints: kept });
    new MutationObserver((changes) => {
      for (const change of changes)
        for (const node of change.addedNodes)
          if (node instanceof HTMLIFrameElement && node.dataset.pdfPrintFrame)
            kept.frames.push(node.dataset.pdfPrintFrame);
    }).observe(document, { childList: true, subtree: true });
  });
}

async function type(page: Page, cell: string, text: string) {
  const nameBox = page.getByRole('textbox', { name: 'Name box' });
  await nameBox.fill(cell);
  await nameBox.press('Enter');
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
}

async function newSpreadsheet(page: Page) {
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
  await type(page, 'A1', 'Quarterly costs');
  await type(page, 'A2', 'Rent');
  await type(page, 'B2', '1200');
  await type(page, 'C2', 'Paid in March');
}

test('Ctrl+P opens the print settings, Next prints the PDF and keeps the settings', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await watchPrints(page);
  await newSpreadsheet(page);

  await page.keyboard.press('ControlOrMeta+p');
  const view = page.getByRole('dialog', { name: VIEW });
  await expect(view).toBeVisible();
  await expect(view.getByRole('img', { name: 'Page 1 of 1' })).toBeVisible();
  await view.getByRole('radio', { name: 'Landscape' }).check();
  await view.getByRole('checkbox', { name: 'Page Numbers' }).check();
  await view.getByRole('checkbox', { name: 'Sheet Name' }).check();
  await expect(view.locator('[data-print-page="1"] svg text').first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('print-settings.png') });

  await view.getByRole('button', { name: 'Next' }).click();
  await expect(view).toBeHidden();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __prints: Kept }).__prints.frames))
    .toEqual(['pdf']);

  // The settings were kept on the sheet: the view opens on them again.
  await (await officeMenuItem(page, ['File', 'Print'])).click();
  await expect(view.getByRole('radio', { name: 'Landscape' })).toBeChecked();
  await expect(view.getByRole('checkbox', { name: 'Page Numbers' })).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(view).toBeHidden();
  expectNoPageErrors(pageErrors);
});

test('Download › PDF exports the pages, their text the cells’ own', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await newSpreadsheet(page);
  await (await officeMenuItem(page, ['File', 'Download', 'PDF (.pdf)'])).click();
  const view = page.getByRole('dialog', { name: VIEW });
  await view.getByRole('checkbox', { name: 'Page Numbers' }).check();
  await expect(view.locator('[data-print-page="1"] svg text').first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('print-export.png') });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    view.getByRole('button', { name: 'Export' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.pdf$/);
  await expect(view).toBeHidden();
  const path = test.info().outputPath('sheet.pdf');
  await download.saveAs(path);

  const engine = await createPdfEngine({ wasm: readerWasm() });
  const opened = await engine.open(new Uint8Array(readFileSync(path)));
  expect(opened.ok).toBe(true);
  if (!opened.ok) return;
  expect(opened.pages).toHaveLength(1);
  const text = (await engine.pageText(0))!.text.replace(/\s+/g, ' ');
  expect(text).toContain('Quarterly costs');
  expect(text).toContain('Rent');
  expect(text).toContain('1200');
  expect(text).toContain('Paid in March');
  expect(text).toContain('1 of 1');
  expectNoPageErrors(pageErrors);
});

// files-and-print.md "Download": Keep a PDF copy in LiveDoc stores the PDF Export would write as a PDF document beside
// the spreadsheet, said by a toast whose Open shows it in a new browser tab.
test('Keep a PDF copy keeps the PDF as a PDF document, opened from its toast', async ({
  page,
  context,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await newSpreadsheet(page);
  await (await officeMenuItem(page, ['File', 'Keep a PDF copy in LiveDoc'])).click();
  const view = page.getByRole('dialog', { name: VIEW });
  await expect(view.locator('[data-print-page="1"] svg text').first()).toBeVisible();
  await view.getByRole('button', { name: 'Keep' }).click();
  await expect(view).toBeHidden({ timeout: 30_000 });
  const kept = page.getByText(/^Kept a PDF copy of “.+”\.$/);
  await expect(kept).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('sheet-kept-copy.png') });
  const [opened] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('button', { name: /^Open the PDF copy of/ }).click(),
  ]);
  await expect(opened.locator('[data-pdf-surface="ready"]')).toBeVisible({ timeout: 30_000 });
  await expect(opened.getByText('Quarterly costs')).toBeVisible({ timeout: 30_000 });
  expectNoPageErrors(pageErrors);
});

// files-and-print.md "Set Custom Page Breaks" (D598): a break dragged lands on a row line and becomes custom; the
// pages follow it, and Next keeps it on the sheet.
test('Set Custom Page Breaks drags a break, and the pages follow it', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await watchPrints(page);
  await newSpreadsheet(page);
  await page.setViewportSize({ width: 1280, height: 1200 });
  await type(page, 'A80', 'Total');
  await (await officeMenuItem(page, ['File', 'Print'])).click();
  const view = page.getByRole('dialog', { name: VIEW });
  await view.getByRole('combobox', { name: 'Scale' }).selectOption('normal');
  await expect(view.locator('[data-print-pages]')).toHaveAttribute('data-print-pages', '2');

  await view.getByRole('button', { name: 'Set Custom Page Breaks' }).click();
  const brk = view.getByRole('separator', { name: /^Page break before row/ }).first();
  await expect(brk).toHaveAttribute('aria-valuetext', /automatic$/);
  await brk.scrollIntoViewIfNeeded();
  const box = (await brk.boundingBox())!;
  const x = box.x + 200;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let step = 1; step <= 10; step++) await page.mouse.move(x, y - step * 70);
  await page.mouse.up();
  await expect(brk).toHaveAttribute('aria-valuetext', /custom$/);
  const row = Number(await brk.getAttribute('aria-valuenow'));
  expect(row).toBeGreaterThan(1);
  expect(row).toBeLessThan(20);
  await expect(view.locator('[data-print-breaks] svg text').first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('print-breaks.png') });

  await view.getByRole('button', { name: 'Confirm Breaks' }).click();
  await expect(view.locator('[data-print-pages]')).toHaveAttribute('data-print-pages', '3');
  await view.getByRole('button', { name: 'Next' }).click();
  await expect(view).toBeHidden();

  // Kept on the sheet: the break view opens on it again.
  await (await officeMenuItem(page, ['File', 'Print'])).click();
  await view.getByRole('button', { name: 'Set Custom Page Breaks' }).click();
  await expect(
    view.getByRole('separator', { name: `Page break before row ${row}` }),
  ).toHaveAttribute('aria-valuetext', /custom$/);
  expectNoPageErrors(pageErrors);
});

// files-and-print.md "Show Notes" (D599) and "Edit Custom Fields" (D700): the notes print on a page of their own
// after the cells, and a custom footer's words and fields print on every page.
test('Show Notes and a custom footer print in the exported PDF', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await newSpreadsheet(page);
  const nameBox = page.getByRole('textbox', { name: 'Name box' });
  await nameBox.fill('B2');
  await nameBox.press('Enter');
  await page.getByRole('grid').focus();
  await page.keyboard.press('Shift+F2');
  await expect(page.getByRole('textbox', { name: 'Note' })).toBeFocused();
  await page.keyboard.type('Checked by finance');
  await page.keyboard.press('Escape');

  await (await officeMenuItem(page, ['File', 'Download', 'PDF (.pdf)'])).click();
  const view = page.getByRole('dialog', { name: VIEW });
  await view.getByRole('checkbox', { name: 'Show Notes' }).check();
  await expect(view.locator('[data-print-pages]')).toHaveAttribute('data-print-pages', '2');
  await view.getByRole('button', { name: 'Edit Custom Fields' }).click();
  const footer = view.getByRole('textbox', { name: 'Footer Left' });
  await footer.fill('Draft for ');
  await view.getByRole('combobox', { name: 'Insert Field' }).selectOption('title');
  await expect(footer).toHaveValue('Draft for {title}');
  await view.locator('[data-print-page="2"]').scrollIntoViewIfNeeded();
  await expect(view.locator('[data-print-page="2"] svg text').first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('print-notes.png') });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    view.getByRole('button', { name: 'Export' }).click(),
  ]);
  const path = test.info().outputPath('notes.pdf');
  await download.saveAs(path);

  const engine = await createPdfEngine({ wasm: readerWasm() });
  const opened = await engine.open(new Uint8Array(readFileSync(path)));
  expect(opened.ok).toBe(true);
  if (!opened.ok) return;
  expect(opened.pages).toHaveLength(2);
  const notes = (await engine.pageText(1))!.text.replace(/\s+/g, ' ');
  expect(notes).toContain('Notes');
  expect(notes).toContain('B2');
  expect(notes).toContain('Checked by finance');
  expect(notes).toContain('Draft for');
  expectNoPageErrors(pageErrors);
});

// files-and-print.md "What prints of a sheet" (D701): a chart and a sparkline print as the grid draws them, the chart
// as a picture on its page.
test('a chart and a sparkline print on the pages', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await newSpreadsheet(page);
  await type(page, 'A3', 'Food');
  await type(page, 'B3', '400');
  await type(page, 'D2', '=SPARKLINE({1,3,2,5})');
  const nameBox = page.getByRole('textbox', { name: 'Name box' });
  await nameBox.fill('A2');
  await nameBox.press('Enter');
  await (await officeMenuItem(page, ['Insert', 'Chart'])).click();
  await expect(page.locator('[data-sheet-chart]')).toHaveCount(1);

  await (await officeMenuItem(page, ['File', 'Download', 'PDF (.pdf)'])).click();
  const view = page.getByRole('dialog', { name: VIEW });
  const first = view.locator('[data-print-page="1"]');
  await expect(first.locator('[data-print-object="chart"]')).toHaveCount(1);
  await expect(first.locator('svg polyline').first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('print-chart.png') });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    view.getByRole('button', { name: 'Export' }).click(),
  ]);
  const path = test.info().outputPath('chart.pdf');
  await download.saveAs(path);

  const engine = await createPdfEngine({ wasm: readerWasm() });
  const opened = await engine.open(new Uint8Array(readFileSync(path)));
  expect(opened.ok).toBe(true);
  if (!opened.ok) return;
  expect((await engine.pagePictures(0))!.pictures.length).toBeGreaterThanOrEqual(1);
  expectNoPageErrors(pageErrors);
});

// files-and-print.md "Download", Web Page (D702): a zip of a page per sheet and its style sheet, the page the cells'
// table with the chart over it.
test('Download › Web Page zips the sheet as a page, its chart drawn over it', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await newSpreadsheet(page);
  const nameBox = page.getByRole('textbox', { name: 'Name box' });
  await nameBox.fill('A2');
  await nameBox.press('Enter');
  await (await officeMenuItem(page, ['Insert', 'Chart'])).click();
  await expect(page.locator('[data-sheet-chart]')).toHaveCount(1);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    (await officeMenuItem(page, ['File', 'Download', 'Web Page (.html, zipped)'])).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.zip$/);
  const path = test.info().outputPath('sheet.zip');
  await download.saveAs(path);
  const bytes = new Uint8Array(readFileSync(path));
  const listed = listZip(bytes);
  expect(listed.ok).toBe(true);
  if (!listed.ok) return;
  const names = listed.entries.map((entry) => entry.name);
  expect(names).toContain('resources/sheet.css');
  const html = names.find((name) => name.endsWith('.html'))!;
  const read = await readZipEntry(bytes, listed.entries[names.indexOf(html)]!, new ByteBudget(5e6));
  expect(read.ok).toBe(true);
  if (!read.ok) return;
  const text = new TextDecoder().decode(read.bytes);
  expect(text).toContain('Quarterly costs');
  expect(text).toContain('Paid in March');
  expect(text).toMatch(/<div class="object" role="img"[^>]*><svg/);
  expect(text).not.toContain('<script');
  // The page opens as a page of its own, away from the app: its table and chart shown.
  const css = await readZipEntry(
    bytes,
    listed.entries[names.indexOf('resources/sheet.css')]!,
    new ByteBudget(5e6),
  );
  if (!css.ok) return;
  const viewer = await page.context().newPage();
  await viewer.setViewportSize({ width: 1100, height: 520 });
  await viewer.setContent(
    text.replace(
      '<link rel="stylesheet" href="resources/sheet.css">',
      `<style>${new TextDecoder().decode(css.bytes)}</style>`,
    ),
  );
  await expect(viewer.getByRole('cell', { name: 'Quarterly costs' })).toBeVisible();
  await expect(viewer.getByRole('img', { name: 'Chart' })).toBeVisible();
  await viewer.screenshot({ path: test.info().outputPath('web-page.png') });
  await viewer.close();
  expectNoPageErrors(pageErrors);
});
