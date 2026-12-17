import { columnsPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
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

// Split and Join (docs/specs/035-pdf-documents/editing-text.md "Split and Join"): Format > Split box parts the caret's
// box at the caret, Format > Join boxes makes the boxes chosen with ⇧ one; each shared at once, kept across a reload,
// one step of Undo, and changing nothing in the file.

const BOXES = `${PAGE_ONE} [data-pdf-text-box]`;

test('a box is split at the caret and boxes chosen with ⇧ are joined, undone, kept, the file unchanged', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const bytes = await columnsPdf();
  await dropPdf(page, 'Two columns.pdf', bytes);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  // The heading and two columns, each column one box of twelve lines.
  await chooseEditing(page);
  await expect(page.locator(BOXES)).toHaveCount(3);
  const left = page.locator(BOXES).nth(1);
  const column = (await left.boundingBox())!;

  // A press half way down the left column places the caret there; Split box parts the column at its line.
  await left.click({ position: { x: 8, y: column.height / 2 } });
  await expect(left).toHaveAttribute('data-pdf-text-box-held', 'true');
  await (await officeMenuItem(page, ['Format', 'Split box'])).click();
  await expect(page.getByText('Split into 2 text boxes.')).toBeVisible();
  await expect(page.locator(BOXES)).toHaveCount(4);
  const halves = await Promise.all([1, 2].map((at) => page.locator(BOXES).nth(at).boundingBox()));
  expect(halves[0]!.height).toBeLessThan(column.height * 0.75);
  expect(halves[1]!.y).toBeGreaterThan(halves[0]!.y + halves[0]!.height - 4);
  await page.screenshot({ path: test.info().outputPath('pdf-text-box-split.png') });

  // One step of Undo puts the column back; Redo splits it again.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator(BOXES)).toHaveCount(3);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(page.locator(BOXES)).toHaveCount(4);

  // The heading holds the caret, the column's top half is chosen with ⇧: Join boxes makes them one.
  const heading = page.locator(BOXES).first();
  await heading.click({ position: { x: 4, y: 4 } });
  await page
    .locator(BOXES)
    .nth(1)
    .click({ modifiers: ['Shift'], position: { x: 8, y: 8 } });
  await expect(page.locator(`${BOXES}[data-pdf-text-box-chosen="true"]`)).toHaveCount(1);
  await (await officeMenuItem(page, ['Format', 'Join boxes'])).click();
  await expect(page.getByText('Joined 2 text boxes.')).toBeVisible();
  await expect(page.locator(BOXES)).toHaveCount(3);
  await page.screenshot({ path: test.info().outputPath('pdf-text-box-joined.png') });

  // The grouping is the PDF's, kept across a reload; nothing of it reaches the file.
  await page.reload();
  await pageOneDrawn(page);
  await chooseEditing(page);
  await expect(page.locator(BOXES)).toHaveCount(3);
  await chooseMode(page, 'Reviewing');
  expect(sha256(await downloadedPdf(page))).toBe(sha256(bytes));
  expectNoPageErrors(pageErrors);
});
