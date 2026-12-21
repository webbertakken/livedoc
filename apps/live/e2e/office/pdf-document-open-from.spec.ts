import { FIXTURE_LINE, textPdf } from '@livedoc/pdf-documents/testing';
import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem, textDocumentFileChooser } from './office-menus';
import { dropPdf, pageOneDrawn } from './pdf-document-pages';

// files-print-and-sync.md "From an open PDF document": File > Open's Upload takes a PDF, and a PDF dropped on the
// pages is asked about; either opens as a new PDF document, in this browser tab.

async function opened(page: Page, name: string, pages: number) {
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, name, await textPdf(pages));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
}

/** The document open has this many pages: its last is laid out, and none after it. */
async function pageCountSays(page: Page, count: number) {
  await expect(page.locator(`[data-pdf-page="${count}"]`)).toBeAttached({ timeout: 30_000 });
  await expect(page.locator(`[data-pdf-page="${count + 1}"]`)).toHaveCount(0);
}

test('File > Open takes a PDF and opens it as a new PDF document', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await opened(page, 'First.pdf', 2);
  const first = page.url();
  const chooser = await textDocumentFileChooser(page);
  await chooser.setFiles({
    name: 'Second.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await textPdf(4)),
  });
  await page.waitForURL((url) => url.href !== first, { timeout: 30_000 });
  await pageOneDrawn(page);
  await pageCountSays(page, 4);
  expectNoPageErrors(pageErrors);
});

test('a PDF dropped on the pages is asked about, then opened as a new document', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await opened(page, 'Host.pdf', 2);
  const first = page.url();
  const transfer = await page.evaluateHandle(
    ({ base64 }) => {
      const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File([data], 'Dropped.pdf', { type: 'application/pdf' }));
      return dataTransfer;
    },
    { base64: Buffer.from(await textPdf(3)).toString('base64') },
  );
  const target = page.locator('[data-pdf-page="1"]');
  await target.dispatchEvent('dragover', { dataTransfer: transfer });
  await target.dispatchEvent('drop', { dataTransfer: transfer });
  const asked = page.getByRole('dialog', { name: 'Open “Dropped.pdf”' });
  await expect(asked).toBeVisible();
  await asked.getByRole('button', { name: 'Open' }).click();
  await page.waitForURL((url) => url.href !== first, { timeout: 30_000 });
  await pageOneDrawn(page);
  await pageCountSays(page, 3);
  expectNoPageErrors(pageErrors);
});

// files-print-and-sync.md "Other kinds meeting a PDF": File > Open as a text document makes a text document copy of
// the PDF, which opens in this browser tab, its words the PDF's.
test('File > Open as a text document opens a text document copy of the PDF', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await opened(page, 'Words.pdf', 2);
  const first = page.url();
  await (await officeMenuItem(page, ['File', 'Open as a text document'])).click();
  await page.waitForURL((url) => url.href !== first, { timeout: 60_000 });
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText(FIXTURE_LINE).first()).toBeVisible();
  await expect(page.getByText('Page 2').first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('open-as-text.png') });
  expectNoPageErrors(pageErrors);
});
