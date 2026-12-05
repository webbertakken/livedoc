import type { Locator, Page } from '@playwright/test';
import { rotatedPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { downloadedPdf, dropPdf, PAGE_ONE, pageOneDrawn } from './pdf-document-pages';

// Marks on a page the file turns (docs/specs/035-pdf-documents/marks.md "On a page the file turns"): the fixture's first
// page says `/Rotate 90`, so it shows on its side, 792 wide. A stamp and a Text made on it sit and read upright as the
// page reads, their Angle 0 as it reads; "In the file": each is written standing at the page's turn, `Rotate 90`.

/** A press on page one at a point given as fractions of its box. */
async function pressAt(page: Page, first: Locator, [x, y]: [number, number]) {
  const box = (await first.boundingBox())!;
  await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
}

test('a stamp and a Text made on a page the file turns read upright', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const stored = rotatedPdf();
  await dropPdf(page, 'Turned page.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  // The file turns the page a quarter: it shows wider than it is high.
  const shown = (await first.boundingBox())!;
  expect(shown.width).toBeGreaterThan(shown.height);
  const kind = (name: string) => page.locator(`${PAGE_ONE} [data-pdf-mark-kind="${name}"]`);

  // K: an Approved stamp, placed by a press; it reads across the page as it shows, wider than high.
  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('k');
  await pressAt(page, first, [0.3, 0.3]);
  await expect(kind('stamp')).toHaveCount(1);
  const stamp = (await kind('stamp').boundingBox())!;
  expect(stamp.width).toBeGreaterThan(2 * stamp.height);

  // X: a Text typed where pressed, its box upright as it is typed in, its words a line across the page.
  await page.keyboard.press('x');
  await pressAt(page, first, [0.3, 0.6]);
  const typing = page.locator(`${PAGE_ONE} textarea[data-pdf-typing]`);
  await expect(typing).toBeFocused();
  await expect(typing).toHaveCSS('transform', /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
  await page.keyboard.type('Read me upright');
  await page.keyboard.press('Escape');
  await expect(typing).toHaveCount(0);
  const words = kind('text').locator('text');
  await expect(words).toHaveText(['Read me upright']);
  const line = (await words.boundingBox())!;
  expect(line.width).toBeGreaterThan(3 * line.height);
  await page.screenshot({ path: test.info().outputPath('pdf-page-turn-marks.png') });

  // Selected, the stamp's Angle reads 0: upright as the page reads.
  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('v');
  await expect(page.locator('[data-pdf-tool]')).toHaveAttribute('data-pdf-tool', 'select');
  await page.mouse.click(stamp.x + stamp.width / 2, stamp.y + stamp.height / 2);
  await (await officeMenuItem(page, ['Format', 'Properties'])).click();
  const panel = page.getByRole('complementary', { name: 'Properties' });
  await expect(panel.getByLabel('Angle')).toHaveValue('0');
  await page.screenshot({ path: test.info().outputPath('pdf-page-turn-angle.png') });

  // Downloaded: the Stamp and the FreeText each stand at the page's turn in the file.
  const added = (await downloadedPdf(page)).subarray(stored.length).toString('latin1');
  const objects = added.split(/\bendobj\b/);
  for (const subtype of ['Stamp', 'FreeText']) {
    const annotation = objects.filter((object) => object.includes(`/Subtype /${subtype}`));
    expect(annotation).toHaveLength(1);
    expect(annotation[0]).toContain('/Rotate 90');
  }
  expectNoPageErrors(pageErrors);
});

// marks.md "On a page the file turns": a Note's glyph stands at the page's turn; a fill Line runs across the page as it
// reads, level on the screen.
test('a Note and a fill Line made on a page the file turns read upright', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const stored = rotatedPdf();
  await dropPdf(page, 'Turned glyphs.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  const kind = (name: string) => page.locator(`${PAGE_ONE} [data-pdf-mark-kind="${name}"]`);

  // A fill Line pressed in no box: level across the page as it shows.
  await (await officeMenuItem(page, ['Insert', 'Fill marks', 'Line'])).click();
  await expect(page.locator('[data-pdf-tool]')).toHaveAttribute('data-pdf-tool', 'fill-line');
  await pressAt(page, first, [0.5, 0.5]);
  await expect(kind('line')).toHaveCount(1);
  const line = (await kind('line').boundingBox())!;
  expect(line.width).toBeGreaterThan(4 * line.height);

  // A Note: its glyph placed by a press, its thread sent.
  await (await officeMenuItem(page, ['Insert', 'Comment'])).click();
  await expect(page.locator('[data-pdf-tool]')).toHaveAttribute('data-pdf-tool', 'note');
  await pressAt(page, first, [0.3, 0.3]);
  const draft = page.getByRole('group', { name: 'New comment' });
  await draft.getByRole('textbox', { name: 'Add a comment' }).fill('Upright, please.');
  await draft.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(kind('note')).toHaveCount(1);
  await page.screenshot({ path: test.info().outputPath('pdf-page-turn-glyphs.png') });

  // Downloaded: the Note stands at the page's turn; the Line keeps its points.
  const added = (await downloadedPdf(page)).subarray(stored.length).toString('latin1');
  const note = added.split(/\bendobj\b/).filter((object) => /\/Subtype \/Text\b/.test(object));
  expect(note).toHaveLength(1);
  expect(note[0]).toContain('/Rotate 90');
  expectNoPageErrors(pageErrors);
});
