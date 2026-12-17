import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { objectsPdf } from '@livedoc/pdf-documents/testing';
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
import { officeMenuItem } from './office-menus';

// Pictures and shapes (docs/specs/035-pdf-documents/objects.md "Selecting", "Placing", "In the file"): with the Object
// tool in hand a drag moves a picture, Format > Flip flips it and Delete deletes a shape; each is drawn into the page,
// written into the downloaded file, and one step of Undo takes it back.

const OBJECTS = `${PAGE_ONE} [data-pdf-objects]`;

/** The colour of the first page at a place in points (y up), as poppler draws the file at 72 per inch. */
function colourAt(bytes: Uint8Array, x: number, y: number): [number, number, number] {
  const folder = mkdtempSync(join(tmpdir(), 'pdf-objects-'));
  const file = join(folder, 'placed.pdf');
  writeFileSync(file, bytes);
  execFileSync('pdftoppm', [
    '-r',
    '72',
    '-f',
    '1',
    '-l',
    '1',
    '-singlefile',
    file,
    join(folder, 'page'),
  ]);
  const ppm = readFileSync(join(folder, 'page.ppm'));
  // P6, its width and height, its depth, each on a line of its own; then a pixel's three bytes from the top.
  const header = ppm.subarray(0, 40).toString('latin1').split(/\s+/);
  const width = Number(header[1]);
  const start = ppm.indexOf('\n', ppm.indexOf('\n', ppm.indexOf('\n') + 1) + 1) + 1;
  const at = start + ((792 - Math.round(y)) * width + Math.round(x)) * 3;
  return [ppm[at]!, ppm[at + 1]!, ppm[at + 2]!];
}

const BLUE: [number, number, number] = [0, 0, 255];
const RED: [number, number, number] = [255, 0, 0];
const WHITE: [number, number, number] = [255, 255, 255];

test('a picture is moved and flipped and a shape deleted with the Object tool, each written and undone', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const bytes = objectsPdf();
  await dropPdf(page, 'Objects.pdf', bytes);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  const reviewingBefore = await page.locator(PAGE_ONE).screenshot();

  // The toolbar's Object tool outlines the page's picture and shape as buttons.
  await chooseEditing(page);
  const tool = page.getByRole('button', { name: 'Object tool' });
  await tool.click();
  await expect(tool).toHaveAttribute('aria-pressed', 'true');
  const picture = page.getByRole('button', { name: 'Picture, no description, page 1' });
  const shape = page.getByRole('button', { name: 'Shape, page 1' });
  await expect(picture).toBeVisible();
  await expect(shape).toBeVisible();

  // A drag of the picture moves it 100 points down the page, written once let go.
  const sheet = (await page.locator(PAGE_ONE).boundingBox())!;
  const perPoint = sheet.width / 612;
  const from = { x: sheet.x + 360 * perPoint, y: sheet.y + (792 - 640) * perPoint };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 100 * perPoint, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator(`${OBJECTS} [data-pdf-object-handle="rotate"]`)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-object-moved.png') });
  const moved = await downloadedPdf(page);
  expect(colourAt(moved, 360, 640)).toEqual(WHITE);
  expect(colourAt(moved, 360, 560)).toEqual(BLUE);

  // Format > Flip > Horizontally flips it about its middle: a picture of one colour looks the same, written so.
  await (await officeMenuItem(page, ['Format', 'Flip', 'Horizontally'])).click();
  await expect.poll(async () => colourAt(await downloadedPdf(page), 360, 560)).toEqual(BLUE);

  // Delete on the shape deletes it: no longer outlined, gone from the page and the file.
  await shape.focus();
  await page.keyboard.press('Delete');
  await expect(shape).toHaveCount(0);
  const deleted = await downloadedPdf(page);
  expect(colourAt(deleted, 120, 625)).toEqual(WHITE);
  expect(colourAt(deleted, 360, 560)).toEqual(BLUE);

  // Three steps of Undo take the delete, the flip and the move back: the file is the one dropped.
  await page.keyboard.press('Escape');
  await chooseMode(page, 'Reviewing');
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect
    .poll(async () => (await page.locator(PAGE_ONE).screenshot()).equals(reviewingBefore))
    .toBe(true);
  const back = await downloadedPdf(page);
  expect(sha256(back)).toBe(sha256(bytes));
  expect(colourAt(back, 120, 625)).toEqual(RED);
  expectNoPageErrors(pageErrors);
});
