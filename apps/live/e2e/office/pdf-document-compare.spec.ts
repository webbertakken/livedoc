import { comparePdfs } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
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
  await expect(view.locator('[data-pdf-compare-summary]')).toHaveText('1 replaced · 1 page added');
  const list = view.getByRole('navigation', { name: 'Differences' });
  await expect(list.getByRole('button')).toHaveText([
    'Page 1: ‘thirty’ replaced by ‘sixty’',
    'Page 2 added',
  ]);
  // Rows: three matched pages and the one added, beside an empty place saying so.
  await expect(view.locator('[data-pdf-compare-row]')).toHaveCount(4);
  await expect(view.locator('[data-pdf-compare-row="added"]')).toContainText('Page added');
  // The word replaced, tinted on both sides once the pages are drawn.
  await expect(view.locator('[data-pdf-compare-tint="left"]')).toHaveCount(1, { timeout: 30_000 });
  await expect(view.locator('[data-pdf-compare-tint="right"]')).toHaveCount(1);

  await view.getByRole('button', { name: 'Next' }).click();
  await expect(list.getByRole('button', { name: /replaced/ })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect(view.locator('[data-pdf-compare-current]')).toHaveCount(2);
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('pdf-compare-view.png') });

  await view.getByRole('button', { name: 'Close' }).click();
  await expect(view).toBeHidden();
  expectNoPageErrors(pageErrors);
});
