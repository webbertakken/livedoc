import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { createPdfEngine } from '@livedoc/pdf-documents/engine';
import { readerWasm } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';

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
