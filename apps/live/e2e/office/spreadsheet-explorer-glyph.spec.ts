import { expect, expectNoPageErrors, test } from '../fixtures';

// A spreadsheet's thumbnail with no picture (docs/specs/029-sheets/spreadsheet.md "In the Explorer", D519): a blank
// spreadsheet's row and card show its grid, captioned where there is room, never the undrawn diagram.

const READY = '[data-spreadsheet-surface="ready"]';
const SHEET_GLYPH = '[data-thumbnail-glyph="spreadsheet"]';

test("a blank spreadsheet shows its grid in the Explorer's list and cards", async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
  const documentId = new URL(page.url()).pathname.split('/')[2]!;

  await page.goto('/explorer/all');
  const entry = page.locator(`[data-explorer-document="${documentId}"]`).first();
  await expect(entry.locator(SHEET_GLYPH)).toBeVisible();

  // Classic's list and cards.
  await page.goto('/explorer/all?design=classic');
  await page.getByRole('button', { name: 'List view' }).click();
  await expect(entry.locator(SHEET_GLYPH)).toBeVisible();
  await expect(entry.locator('[data-thumbnail-glyph="diagram"]')).toHaveCount(0);

  await page.getByRole('button', { name: 'Card view' }).click();
  const card = page.locator(`[data-explorer-document="${documentId}"]`).first();
  await expect(card.locator(SHEET_GLYPH)).toBeVisible();
  await expect(card.getByText('No cells yet')).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('spreadsheet-explorer-glyph.png'),
    animations: 'disabled',
  });
  expectNoPageErrors(pageErrors);
});
