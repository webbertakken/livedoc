import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  objectsPdf,
  overlappingObjectsPdf,
  pngOf,
  ringPdf,
  TINY_JPEG,
} from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import {
  chooseEditing,
  chooseMode,
  downloadedPdf,
  dropPdf,
  PAGE_ONE,
  pageOneDrawn,
  sha256,
  expectPageShot,
  pageShot,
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
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const bytes = objectsPdf();
  await dropPdf(page, 'Objects.pdf', bytes);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  const reviewingBefore = await pageShot(page);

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
  await expectPageShot(page, reviewingBefore, true);
  const back = await downloadedPdf(page);
  expect(sha256(back)).toBe(sha256(bytes));
  expect(colourAt(back, 120, 625)).toEqual(RED);
  expectNoPageErrors(pageErrors);
});

const GREEN: [number, number, number] = [0, 160, 0];

/** Whether two colours are within a JPEG's rounding of each other. */
const near = (one: readonly number[], two: readonly number[]) =>
  one.every((value, at) => Math.abs(value - two[at]!) <= 6);

// objects.md "Pictures": Insert > Picture puts a picture on the page in view at its natural size, its alt text asked
// at once; a picture file dropped lands where it was dropped; Format > Replace picture puts another in its place,
// Save picture saves it as it came, and each is written into the downloaded file.
test('a picture is inserted, described, dropped, replaced and saved as it came', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Objects.pdf', objectsPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  // Insert > Picture: a green PNG of 40 by 20 pixels lands 30 by 15 points on the page's middle, its alt text asked.
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Picture', exact: true }).click(),
  ]);
  await chooser.setFiles({
    name: 'bar.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngOf(40, 20, [...GREEN, 255])),
  });
  const asked = page.getByRole('dialog', { name: 'Alt text' });
  await expect(asked).toBeVisible();
  await asked.getByLabel('Description').fill('A green bar');
  await page.screenshot({ path: test.info().outputPath('pdf-picture-alt-text.png') });
  await asked.getByRole('button', { name: 'OK' }).click();
  const added = page.getByRole('button', { name: 'Picture: A green bar, page 1' });
  await expect(added).toBeVisible();
  await expect(page.getByRole('button', { name: 'Object tool' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await (await officeMenuItem(page, ['View', 'Zoom', 'Fit page'])).click();
  await page.screenshot({ path: test.info().outputPath('pdf-picture-inserted.png') });
  const inserted = await downloadedPdf(page);
  expect(colourAt(inserted, 306, 396)).toEqual(GREEN);
  expect(colourAt(inserted, 330, 396)).toEqual(WHITE);

  // A picture file dropped on the page lands centred where it was dropped; its alt text skipped.
  const sheet = (await page.locator(PAGE_ONE).boundingBox())!;
  const perPoint = sheet.width / 612;
  const png = [...pngOf(40, 20, [...GREEN, 255])];
  await page.locator(PAGE_ONE).evaluate(
    (element, { bytes, x, y }) => {
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array(bytes)], 'drop.png', { type: 'image/png' }));
      element.dispatchEvent(
        new DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          clientX: x,
          clientY: y,
          dataTransfer: data,
        }),
      );
    },
    { bytes: png, x: sheet.x + 150 * perPoint, y: sheet.y + (792 - 200) * perPoint },
  );
  await expect(asked).toBeVisible();
  await asked.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Picture, no description, page 1' })).toHaveCount(
    2,
  );
  const dropped = await downloadedPdf(page);
  expect(colourAt(dropped, 150, 200)).toEqual(GREEN);

  // Format > Replace picture puts a blue JPEG in the inserted picture's place and bounds.
  await added.focus();
  const [replacing] = await Promise.all([
    page.waitForEvent('filechooser'),
    (await officeMenuItem(page, ['Format', 'Replace picture'])).click(),
  ]);
  await replacing.setFiles({
    name: 'blue.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(TINY_JPEG),
  });
  await expect
    .poll(async () => near(colourAt(await downloadedPdf(page), 306, 396), [51, 102, 204]))
    .toBe(true);
  await expect(added).toBeVisible();

  // Format > Save picture saves the JPEG as it came.
  await added.focus();
  const [saved] = await Promise.all([
    page.waitForEvent('download'),
    (await officeMenuItem(page, ['Format', 'Save picture'])).click(),
  ]);
  expect(saved.suggestedFilename()).toBe('Objects picture.jpg');
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-picture-')), 'saved.jpg');
  await saved.saveAs(file);
  expect(readFileSync(file).equals(Buffer.from(TINY_JPEG))).toBe(true);
  expectNoPageErrors(pageErrors);
});

// objects.md "Pictures": Crop. Format > Crop puts the picture selected into cropping; a handle cuts its side, what is
// left staying put, written as a clip; an arrow cuts more; one step of Undo gives each back.
test('a picture is cropped by its handle and by an arrow, written and undone', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Objects.pdf', objectsPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  await page.getByRole('button', { name: 'Object tool' }).click();
  const picture = page.getByRole('button', { name: 'Picture, no description, page 1' });
  await picture.focus();
  await (await officeMenuItem(page, ['Format', 'Crop'])).click();
  await expect(page.locator(`${OBJECTS} [data-pdf-object-cropping]`)).toHaveCount(8);
  await expect(page.locator(`${OBJECTS} [data-pdf-object-handle="rotate"]`)).toHaveCount(0);

  // The left handle dragged half way in: the picture's left half cut, its right half where it stood.
  const left = page.locator(`${OBJECTS} [data-pdf-object-handle="-1,0"]`);
  const sheet = (await page.locator(PAGE_ONE).boundingBox())!;
  const perPoint = sheet.width / 612;
  const handle = (await left.boundingBox())!;
  const from = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 60 * perPoint, from.y, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator(`${OBJECTS} [data-pdf-object-uncut]`)).toBeVisible();
  await expect.poll(async () => colourAt(await downloadedPdf(page), 330, 640)).toEqual(WHITE);
  await page.screenshot({ path: test.info().outputPath('pdf-object-cropped.png') });
  const cropped = await downloadedPdf(page);
  expect(colourAt(cropped, 400, 640)).toEqual(BLUE);

  // ↓ cuts the bottom side: ⇧ ten points of it.
  await picture.focus();
  await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(async () => colourAt(await downloadedPdf(page), 400, 605)).toEqual(WHITE);
  expect(colourAt(await downloadedPdf(page), 400, 640)).toEqual(BLUE);

  // Escape ends cropping, the tool still in hand; two steps of Undo give the picture back whole.
  await page.keyboard.press('Escape');
  await expect(page.locator(`${OBJECTS} [data-pdf-object-handle="rotate"]`)).toBeVisible();
  await page.keyboard.press('Escape');
  await chooseMode(page, 'Reviewing');
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => colourAt(await downloadedPdf(page), 330, 605)).toEqual(BLUE);
  expectNoPageErrors(pageErrors);
});

// objects.md "Shapes": What restyles it. With the shape selected, the Shape group's Fill None empties it, its Colour
// outlines it and Line width widens the outline; each written into the file, and Undo takes it back.
test('a shape is restyled from the Shape group, written and undone', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const bytes = objectsPdf();
  await dropPdf(page, 'Objects.pdf', bytes);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  await page.getByRole('button', { name: 'Object tool' }).click();
  await page.getByRole('button', { name: 'Shape, page 1' }).focus();
  const toolbar = page.getByRole('toolbar', { name: 'Toolbar' });

  // Fill None takes the red inside away.
  await toolbar.getByRole('button', { name: 'Fill', exact: true }).click();
  await page.getByRole('group', { name: 'Fill' }).getByRole('button', { name: 'None' }).click();
  await expect.poll(async () => colourAt(await downloadedPdf(page), 120, 625)).toEqual(WHITE);

  // Colour outlines it in blue; Line width 8 pt widens the outline past its old edge.
  await toolbar.getByRole('button', { name: 'Colour', exact: true }).click();
  await page
    .getByRole('group', { name: 'Colour' })
    .getByRole('group', { name: 'Dark' })
    .getByRole('button', { name: 'Blue' })
    .click();
  await toolbar.getByRole('button', { name: /^Line width/ }).click();
  await page.getByRole('menuitemradio', { name: '8 pt' }).click();
  await expect.poll(async () => colourAt(await downloadedPdf(page), 70, 625)).not.toEqual(WHITE);
  const outlined = await downloadedPdf(page);
  expect(colourAt(outlined, 120, 625)).toEqual(WHITE);
  await page.screenshot({ path: test.info().outputPath('pdf-shape-restyled.png') });

  // Three steps of Undo give the file back as it was dropped.
  await page.keyboard.press('Escape');
  await chooseMode(page, 'Reviewing');
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => sha256(await downloadedPdf(page))).toBe(sha256(bytes));
  expectNoPageErrors(pageErrors);
});

// objects.md "Shapes": Add, How it is drawn. In Editing, Insert > Shape > Rectangle draws page content, selected with
// the Object tool, written into the file as a path; Undo takes it away.
test('a rectangle drawn in Editing is page content, written and undone', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const bytes = objectsPdf();
  await dropPdf(page, 'Objects.pdf', bytes);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  await (await officeMenuItem(page, ['Insert', 'Shape', 'Rectangle'])).click();

  const sheet = (await page.locator(PAGE_ONE).boundingBox())!;
  const perPoint = sheet.width / 612;
  const at = (x: number, y: number) => ({
    x: sheet.x + x * perPoint,
    y: sheet.y + (792 - y) * perPoint,
  });
  const from = at(400, 520);
  const to = at(500, 450);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();

  // Selected with the Object tool; no mark was made.
  const shapes = page.getByRole('button', { name: 'Shape, page 1' });
  await expect(shapes).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Object tool' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect.poll(async () => colourAt(await downloadedPdf(page), 400, 485)).not.toEqual(WHITE);
  const drawn = await downloadedPdf(page);
  expect(colourAt(drawn, 450, 485)).toEqual(WHITE);
  await page.screenshot({ path: test.info().outputPath('pdf-shape-added.png') });

  await page.keyboard.press('Escape');
  await chooseMode(page, 'Reviewing');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => sha256(await downloadedPdf(page))).toBe(sha256(bytes));
  expectNoPageErrors(pageErrors);
});

// objects.md "Arranging": The steps, In the file. Format > Arrange brings the shape beneath to the front and sends it
// back again, each drawn, written into the file in that order, and one step of Undo.
test('a shape is brought to front and sent back with Format > Arrange, written and undone', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const bytes = overlappingObjectsPdf();
  await dropPdf(page, 'Overlapping.pdf', bytes);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  await page.getByRole('button', { name: 'Object tool' }).click();
  const shapes = page.getByRole('button', { name: 'Shape, page 1' });
  await expect(shapes).toHaveCount(2);
  // The red rectangle, beneath the blue one where they overlap.
  await page.locator(`${OBJECTS} [data-pdf-object="o:0"]`).focus();
  expect(colourAt(bytes, 150, 640)).toEqual(BLUE);

  await (await officeMenuItem(page, ['Format', 'Arrange', 'Bring to front'])).click();
  await expect.poll(async () => colourAt(await downloadedPdf(page), 150, 640)).toEqual(RED);
  // Now on top, it is listed last; Bring forward is dimmed for it.
  await expect(page.locator(`${OBJECTS} [data-pdf-object]`).last()).toHaveAttribute(
    'data-pdf-object',
    'o:0',
  );
  await expect(await officeMenuItem(page, ['Format', 'Arrange', 'Bring forward'])).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.screenshot({ path: test.info().outputPath('pdf-shape-brought-to-front.png') });

  await page.locator(`${OBJECTS} [data-pdf-object="o:0"]`).focus();
  await (await officeMenuItem(page, ['Format', 'Arrange', 'Send to back'])).click();
  await expect.poll(async () => colourAt(await downloadedPdf(page), 150, 640)).toEqual(BLUE);

  await page.keyboard.press('Escape');
  await chooseMode(page, 'Reviewing');
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => sha256(await downloadedPdf(page))).toBe(sha256(bytes));
  expectNoPageErrors(pageErrors);
});

// objects.md "Selecting": Several selected; "Arranging": Align. A rectangle drawn from where no object is selects both
// rectangles; Format > Align objects > Left lines the blue one up with the red one's left side, written and undone.
test('two shapes selected by a rectangle are aligned left, written and undone', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const bytes = overlappingObjectsPdf();
  await dropPdf(page, 'Overlapping.pdf', bytes);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  await page.getByRole('button', { name: 'Object tool' }).click();
  await expect(page.getByRole('button', { name: 'Shape, page 1' })).toHaveCount(2);

  const sheet = (await page.locator(PAGE_ONE).boundingBox())!;
  const perPoint = sheet.width / 612;
  const at = (x: number, y: number) => ({
    x: sheet.x + x * perPoint,
    y: sheet.y + (792 - y) * perPoint,
  });
  // From below the blue one's right, up across both.
  const from = at(250, 590);
  const to = at(100, 640);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator(`${OBJECTS} [aria-pressed="true"]`)).toHaveCount(2);
  await page.screenshot({ path: test.info().outputPath('pdf-shapes-selected.png') });

  // The blue rectangle, 122 to 222 across, moves to start at 72 with the red one.
  expect(colourAt(bytes, 210, 665)).toEqual(BLUE);
  await (await officeMenuItem(page, ['Format', 'Align objects', 'Left'])).click();
  await expect.poll(async () => colourAt(await downloadedPdf(page), 210, 665)).toEqual(WHITE);
  const aligned = await downloadedPdf(page);
  expect(colourAt(aligned, 80, 665)).toEqual(BLUE);
  expect(colourAt(aligned, 80, 610)).toEqual(RED);
  await page.screenshot({ path: test.info().outputPath('pdf-shapes-aligned.png') });

  await page.keyboard.press('Escape');
  await chooseMode(page, 'Reviewing');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => sha256(await downloadedPdf(page))).toBe(sha256(bytes));
  expectNoPageErrors(pageErrors);
});

// objects.md "Save picture in the context menu": in Reviewing, a right-click on the picture offers Save picture,
// which saves it as the file holds it; on the shape beside it, the menu offers none.
test('a picture is saved from the context menu outside Editing', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Objects.pdf', objectsPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  const sheet = (await page.locator(PAGE_ONE).boundingBox())!;
  const perPoint = sheet.width / 612;
  const at = (x: number, y: number) => ({
    x: sheet.x + x * perPoint,
    y: sheet.y + (792 - y) * perPoint,
  });
  const menu = page.getByRole('menu', { name: 'Context menu' });
  const save = menu.getByRole('menuitem', { name: 'Save picture', exact: true });

  // The red rectangle is no picture.
  const shape = at(120, 625);
  await page.mouse.move(shape.x - 5, shape.y);
  await page.mouse.move(shape.x, shape.y);
  await page.mouse.click(shape.x, shape.y, { button: 'right' });
  await expect(menu).toBeVisible();
  await expect(save).toHaveCount(0);
  await page.keyboard.press('Escape');

  // The blue picture, 300 to 420 across and 600 to 680 up.
  const picture = at(360, 640);
  await page.mouse.move(picture.x - 5, picture.y);
  await expect
    .poll(async () => {
      await page.mouse.move(picture.x, picture.y);
      await page.mouse.click(picture.x, picture.y, { button: 'right' });
      const offered = await save.count();
      if (!offered) await page.keyboard.press('Escape');
      return offered;
    })
    .toBe(1);
  await page.screenshot({ path: test.info().outputPath('pdf-picture-context-menu.png') });
  const [saved] = await Promise.all([page.waitForEvent('download'), save.click()]);
  expect(saved.suggestedFilename()).toBe('Objects picture.png');
  expectNoPageErrors(pageErrors);
});

// objects.md "Arranging": Copy, Paste, Duplicate, Where a paste lands. A rectangle drawn in Editing is copied by its
// key, pasted from Edit a step right and down, duplicated a step further, each written into the file and undone.
test('a shape is copied, pasted and duplicated a step on, written and undone', async ({
  page,
  context,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const bytes = objectsPdf();
  await dropPdf(page, 'Objects.pdf', bytes);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  await (await officeMenuItem(page, ['Insert', 'Shape', 'Rectangle'])).click();
  const sheet = (await page.locator(PAGE_ONE).boundingBox())!;
  const perPoint = sheet.width / 612;
  const at = (x: number, y: number) => ({
    x: sheet.x + x * perPoint,
    y: sheet.y + (792 - y) * perPoint,
  });
  const from = at(400, 520);
  const to = at(500, 450);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  const shapes = page.getByRole('button', { name: 'Shape, page 1' });
  await expect(shapes).toHaveCount(2);
  await expect.poll(async () => colourAt(await downloadedPdf(page), 400, 485)).not.toEqual(WHITE);

  await page.keyboard.press('ControlOrMeta+c');
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain('livedoc.pdf-content');
  await (await officeMenuItem(page, ['Edit', 'Paste'])).click();
  await expect(shapes).toHaveCount(3);
  // The copy's left side, 10 points right of the source's, and 10 down.
  await expect.poll(async () => colourAt(await downloadedPdf(page), 410, 480)).not.toEqual(WHITE);
  expect(colourAt(await downloadedPdf(page), 410, 515)).toEqual(WHITE);
  await page.screenshot({ path: test.info().outputPath('pdf-shape-pasted.png') });

  await (await officeMenuItem(page, ['Edit', 'Duplicate'])).click();
  await expect(shapes).toHaveCount(4);
  await expect.poll(async () => colourAt(await downloadedPdf(page), 420, 470)).not.toEqual(WHITE);
  await page.screenshot({ path: test.info().outputPath('pdf-shape-duplicated.png') });

  await page.keyboard.press('Escape');
  await chooseMode(page, 'Reviewing');
  for (const _ of [1, 2, 3]) await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => sha256(await downloadedPdf(page))).toBe(sha256(bytes));
  expectNoPageErrors(pageErrors);
});

// objects.md "A copied shape": a shape the file came with, of curves and with a hole no Shape tool draws, is copied as
// the page draws it, onto its own page and into another PDF.
test('a shape the file came with is pasted on its page and into another PDF', async ({
  page,
  context,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 1280, height: 900 });
  const opened = async (name: string, bytes: Uint8Array) => {
    await page.goto('/explorer/all');
    await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
    await dropPdf(page, name, bytes);
    await page.waitForURL(/\/document\//, { timeout: 30_000 });
    await pageOneDrawn(page);
    await chooseEditing(page);
  };
  const shapes = page.getByRole('button', { name: 'Shape, page 1' });
  await opened('Ring.pdf', ringPdf());
  await (await officeMenuItem(page, ['View', 'Edit objects'])).click();
  await expect(shapes).toHaveCount(1);
  const sheet = (await page.locator(PAGE_ONE).boundingBox())!;
  const perPoint = sheet.width / 612;
  await page.mouse.click(sheet.x + 275 * perPoint, sheet.y + (792 - 500) * perPoint);
  await expect(shapes.first()).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ControlOrMeta+c');
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain('"shape":"path"');
  await (await officeMenuItem(page, ['Edit', 'Paste'])).click();
  await expect(shapes).toHaveCount(2);

  // A step right and down: its right edge past the ring's own, both holes still seen through where they meet.
  await expect.poll(async () => colourAt(await downloadedPdf(page), 306, 490)).toEqual(RED);
  const pasted = await downloadedPdf(page);
  expect(colourAt(pasted, 205, 495)).toEqual(WHITE);
  expect(colourAt(pasted, 105, 500)).toEqual(RED);
  await page.waitForTimeout(1_000);
  await page.screenshot({
    path: test.info().outputPath('pdf-own-shape-pasted.png'),
    animations: 'disabled',
  });

  // Another PDF: at the same place on its page.
  await opened('Objects.pdf', objectsPdf());
  await (await officeMenuItem(page, ['Edit', 'Paste'])).click();
  await expect(shapes).toHaveCount(2);
  await expect.poll(async () => colourAt(await downloadedPdf(page), 275, 500)).toEqual(RED);
  expect(colourAt(await downloadedPdf(page), 200, 500)).toEqual(WHITE);
  expectNoPageErrors(pageErrors);
});
