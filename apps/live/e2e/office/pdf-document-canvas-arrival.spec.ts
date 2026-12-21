import { textPdf } from '@livedoc/pdf-documents/testing';
import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, openStartBlank, test } from '../fixtures';
import { pageOneDrawn } from './pdf-document-pages';

// files-print-and-sync.md "On an open canvas document": a PDF dropped or pasted on a canvas joins the document as a
// PDF tab, unselected, and a toast names it with Open, which selects it.

test.use({ viewport: { width: 1280, height: 860 } });

/** A transfer in the page holding one PDF file of `pages` pages. */
async function pdfTransfer(page: Page, name: string, pages: number) {
  return page.evaluateHandle(
    ({ base64, name }) => {
      const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const transfer = new DataTransfer();
      transfer.items.add(new File([data], name, { type: 'application/pdf' }));
      return transfer;
    },
    { base64: Buffer.from(await textPdf(pages)).toString('base64'), name },
  );
}

const tabStrip = (page: Page) => page.locator('[data-document-group]');

test('a PDF dropped on the canvas joins as a tab, opened from its toast', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await openStartBlank(page);
  const canvas = page.locator('[data-canvas-root]');
  const transfer = await pdfTransfer(page, 'Dropped.pdf', 2);
  await canvas.dispatchEvent('dragover', { dataTransfer: transfer });
  await canvas.dispatchEvent('drop', { dataTransfer: transfer });

  const toast = page.getByText('“Dropped” was added as a PDF tab.');
  await expect(toast).toBeVisible({ timeout: 30_000 });
  await expect(tabStrip(page).getByText('Dropped', { exact: true })).toBeVisible();
  await expect(canvas).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-canvas-drop.png') });

  await page.getByRole('button', { name: 'Open the PDF tab “Dropped”' }).click();
  await pageOneDrawn(page);
  await expect(toast).toBeHidden();
  expectNoPageErrors(pageErrors);
});

test('a PDF pasted on the canvas joins as a tab', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await openStartBlank(page);
  const transfer = await pdfTransfer(page, 'Pasted.pdf', 1);
  await page.evaluate((clipboardData) => {
    document.body.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
    );
  }, transfer);

  await expect(page.getByText('“Pasted” was added as a PDF tab.')).toBeVisible({
    timeout: 30_000,
  });
  await expect(tabStrip(page).getByText('Pasted', { exact: true })).toBeVisible();
  await expect(page.locator('[data-canvas-root]')).toBeVisible();
  expectNoPageErrors(pageErrors);
});
