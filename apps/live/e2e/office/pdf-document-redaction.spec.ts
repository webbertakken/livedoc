import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  chooseMode,
  downloadedPdf,
  dragAcrossFirstLine,
  dropPdf,
  PAGE_ONE,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// Mark for redaction (docs/specs/035-pdf-documents/redaction-and-protection.md "Marking", "A redaction mark"): with the
// tool in hand in Editing, a drag across text marks that text and a drag begun on no text marks an area; each is drawn
// outlined, hovered as it will look applied, and baked as the standard's `Redact`, nothing yet removed.

test('Mark for redaction marks text and an area, outlined, hovered as applied, and baked as Redact', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Lease.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  const redactions = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="redaction"]`);

  await chooseEditing(page);
  await (await officeMenuItem(page, ['Tools', 'Redact', 'Mark for redaction'])).click();
  await expect(page.locator('[data-pdf-tool]')).toHaveAttribute('data-pdf-tool', 'redaction');

  await dragAcrossFirstLine(page, first, { from: 2, to: 120 });
  await expect(redactions).toHaveCount(1);

  const box = (await first.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.35, { steps: 6 });
  await expect(page.locator(`${PAGE_ONE} [data-pdf-redaction-area]`)).toBeVisible();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.4, { steps: 6 });
  await page.mouse.up();
  await expect(redactions).toHaveCount(2);

  // Hovered, the area shows as it will look applied.
  await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.35);
  await expect(page.locator(`${PAGE_ONE} [data-pdf-redaction-applied]`)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-redaction-hovered-dark.png') });
  await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.2);
  await expect(page.locator(`${PAGE_ONE} [data-pdf-redaction-applied]`)).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('pdf-redaction-marked-dark.png') });

  const baked = (await downloadedPdf(page)).toString('latin1');
  expect(baked.match(/\/Subtype\s*\/Redact/g)).toHaveLength(2);
  expect(baked).toContain('/QuadPoints');

  // Back in Reviewing the marks still show, and the tool is put down.
  await chooseMode(page, 'Reviewing');
  await expect(redactions).toHaveCount(2);
  await expect(page.locator('[data-pdf-tool]')).toHaveAttribute('data-pdf-tool', 'select');
  expectNoPageErrors(pageErrors);
});
