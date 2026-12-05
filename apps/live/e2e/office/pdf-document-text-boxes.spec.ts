import { columnsPdf, taggedPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import {
  chooseEditing,
  chooseMode,
  downloadedPdf,
  dropPdf,
  PAGE_ONE,
  pageOneDrawn,
  sha256,
  withEditing,
} from './pdf-document-pages';

// Text boxes (docs/specs/035-pdf-documents/editing-text.md "Text boxes"): entering Editing shows each page's text as
// boxes of lines and paragraphs, outlined, the one under the pointer more strongly; leaving it shows the page as
// written. Grouping changes no file.

const BOXES = `${PAGE_ONE} [data-pdf-text-box]`;

test('Editing outlines a page’s text as boxes, and leaving it shows the page as written', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const bytes = await columnsPdf();
  await dropPdf(page, 'Two columns.pdf', bytes);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  // Reviewing shows the page as written: no boxes.
  await expect(page.locator('[data-pdf-text-boxes]')).toHaveCount(0);

  // Editing: the heading and each column a box.
  await chooseEditing(page);
  const boxes = page.locator(BOXES);
  await expect(boxes).toHaveCount(3);
  const [heading, left, right] = await Promise.all(
    [0, 1, 2].map(async (at) => (await boxes.nth(at).boundingBox())!),
  );
  expect(heading!.width).toBeGreaterThan(left!.width);
  expect(left!.height).toBeGreaterThan(heading!.height * 6);
  expect(right!.x).toBeGreaterThan(left!.x + left!.width);

  // The box under the pointer is outlined more strongly.
  const stroke = () => boxes.nth(1).evaluate((box) => getComputedStyle(box).stroke);
  const faint = await stroke();
  await page.mouse.move(left!.x + left!.width / 2, left!.y + left!.height / 2);
  await expect.poll(stroke).not.toBe(faint);
  await page.screenshot({ path: test.info().outputPath('pdf-text-boxes.png') });

  // Leaving Editing shows the page as written; the file is the one dropped.
  await chooseMode(page, 'Reviewing');
  await expect(page.locator('[data-pdf-text-boxes]')).toHaveCount(0);
  expect(sha256(await downloadedPdf(page))).toBe(sha256(bytes));
  expectNoPageErrors(pageErrors);
});

test('Editing boxes a tagged page by its tags', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Annual report.pdf', taggedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  // The heading, the paragraph of two lines, the list item with its label, four table cells and the page number.
  await expect(page.locator(BOXES)).toHaveCount(8);
  await page.screenshot({ path: test.info().outputPath('pdf-text-boxes-tagged.png') });
  expectNoPageErrors(pageErrors);
});
