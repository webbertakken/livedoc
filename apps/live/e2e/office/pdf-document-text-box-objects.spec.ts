import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { columnsPdf } from '@livedoc/pdf-documents/testing';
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

// Boxes as objects (docs/specs/035-pdf-documents/editing-text.md "Boxes as objects"): a drag of a box's edge moves it,
// its rotate handle turns it, snapped, and Delete on the selected box deletes it; each is drawn into the page, written
// into the downloaded file, and one step of Undo takes it back.

const BOXES = `${PAGE_ONE} [data-pdf-text-box]`;

/** The first page's words, each with its top edge in points from the page's top, as poppler reads them. */
function wordsOf(bytes: Uint8Array): { word: string; top: number; wide: number; high: number }[] {
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-text-box-objects-')), 'placed.pdf');
  writeFileSync(file, bytes);
  const html = execFileSync('pdftotext', ['-f', '1', '-l', '1', '-bbox', file, '-'], {
    encoding: 'utf8',
  });
  return [
    ...html.matchAll(
      /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g,
    ),
  ].map(([, x0, y0, x1, y1, word]) => ({
    word: word!,
    top: Number(y0),
    wide: Number(x1) - Number(x0),
    high: Number(y1) - Number(y0),
  }));
}

test('a text box is moved by its edge, turned by its handle and deleted, each written and undone', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const bytes = await columnsPdf();
  await dropPdf(page, 'Two columns.pdf', bytes);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  const reviewingBefore = await pageShot(page);
  const [own] = wordsOf(bytes).filter(({ word }) => word === 'Two');

  await chooseEditing(page);
  const heading = page.locator(BOXES).first();
  await expect(heading).toHaveAttribute('role', 'textbox');
  const before = (await heading.boundingBox())!;

  // A drag from the heading's top edge, just outside its outline, moves it down the page.
  await page.mouse.move(before.x + before.width / 2, before.y - 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2, before.y + 60, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await heading.boundingBox())!.y - before.y).toBeGreaterThan(50);
  await page.screenshot({ path: test.info().outputPath('pdf-text-box-moved.png') });

  // The downloaded file holds the heading lower on the page.
  await chooseMode(page, 'Reviewing');
  const moved = wordsOf(await downloadedPdf(page)).find(({ word }) => word === 'Two')!;
  expect(moved.top - own!.top).toBeGreaterThan(30);

  // Its rotate handle, dragged to the box's left, turns it a quarter: it stands taller than wide.
  await chooseEditing(page);
  const placed = (await heading.boundingBox())!;
  await heading.click({ position: { x: placed.width / 2, y: placed.height / 2 } });
  const knob = page.locator(`${PAGE_ONE} [data-pdf-text-box-handle="rotate"]`);
  const at = (await knob.boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(placed.x - 200, placed.y + placed.height / 2 + 3, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(async () => {
      const box = (await heading.boundingBox())!;
      return box.height > box.width;
    })
    .toBe(true);
  await page.screenshot({ path: test.info().outputPath('pdf-text-box-turned.png') });
  await page.keyboard.press('Escape');
  await chooseMode(page, 'Reviewing');
  const turned = wordsOf(await downloadedPdf(page)).find(({ word }) => word === 'columns')!;
  expect(turned.high).toBeGreaterThan(turned.wide);

  // Delete on the selected heading deletes it: no longer outlined, and gone from the file.
  await chooseEditing(page);
  await expect(page.locator(BOXES)).toHaveCount(3);
  await page.locator(BOXES).first().focus();
  await page.keyboard.press('Delete');
  await expect(page.locator(BOXES)).toHaveCount(2);
  await chooseMode(page, 'Reviewing');
  const words = wordsOf(await downloadedPdf(page)).map(({ word }) => word);
  expect(words.join(' ')).not.toContain('heading across');

  // Three steps of Undo take the delete, the turn and the move back: the file is the one dropped.
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expectPageShot(page, reviewingBefore, true);
  expect(sha256(await downloadedPdf(page))).toBe(sha256(bytes));
  expectNoPageErrors(pageErrors);
});

test('the Text box tool adds a box where it is dragged, typed in and written into the file', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const bytes = await columnsPdf();
  await dropPdf(page, 'Two columns.pdf', bytes);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  await expect(page.locator(BOXES)).toHaveCount(3);

  // The toolbar's Text box takes the tool; a drag below the columns adds a box there, open with the caret.
  const tool = page.getByRole('button', { name: 'Text box' });
  await tool.click();
  await expect(tool).toHaveAttribute('aria-pressed', 'true');
  const sheet = (await page.locator(PAGE_ONE).boundingBox())!;
  const columns = (await page.locator(BOXES).nth(1).boundingBox())!;
  const from = { x: sheet.x + sheet.width * 0.2, y: columns.y + columns.height + 60 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + sheet.width * 0.4, from.y, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator(`${PAGE_ONE} [data-pdf-text-field]`)).toBeFocused();
  await expect(tool).toHaveAttribute('aria-pressed', 'false');
  const drawnBefore = await pageShot(page);
  await page.keyboard.type('A note added on the page');
  // The engine draws the words into the page, in the Default font.
  await expectPageShot(page, drawnBefore, false);
  await expect(page.locator(BOXES)).toHaveCount(4);
  await page.screenshot({ path: test.info().outputPath('pdf-text-box-added.png') });
  await page.keyboard.press('Escape');

  // The downloaded file holds the words, below the columns, every other text kept.
  await chooseMode(page, 'Reviewing');
  const added = await downloadedPdf(page);
  const words = wordsOf(added);
  expect(words.map(({ word }) => word).join(' ')).toContain('A note added on the page');
  expect(words.find(({ word }) => word === 'note')!.top).toBeGreaterThan(
    Math.max(...words.filter(({ word }) => word === 'line').map(({ top }) => top)),
  );
  expect(words.map(({ word }) => word).join(' ')).toContain('heading across');

  // One step of Undo takes the box away: the file is the one dropped.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => sha256(await downloadedPdf(page))).toBe(sha256(bytes));
  expectNoPageErrors(pageErrors);
});

// "Boxes as objects": Copy, Paste, Duplicate. A box added and left is selected; ⌘C copies it, Edit > Paste puts it a
// step right and down, Edit > Duplicate a step further, each a new box written into the file and one step of undo.
test('a text box is copied, pasted and duplicated a step on, written and undone', async ({
  page,
  context,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Two columns.pdf', await columnsPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  await expect(page.locator(BOXES)).toHaveCount(3);

  await page.getByRole('button', { name: 'Text box' }).click();
  const sheet = (await page.locator(PAGE_ONE).boundingBox())!;
  const columns = (await page.locator(BOXES).nth(1).boundingBox())!;
  const from = { x: sheet.x + sheet.width * 0.2, y: columns.y + columns.height + 60 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + sheet.width * 0.4, from.y, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.type('Copied note');
  await page.keyboard.press('Escape');
  const source = page.locator(BOXES).last();
  await expect(source).toBeFocused();
  const at = (await source.boundingBox())!;
  const sourceName = await source.getAttribute('data-pdf-text-box');

  await page.keyboard.press('ControlOrMeta+c');
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain('livedoc.pdf-content');
  await (await officeMenuItem(page, ['Edit', 'Paste'])).click();
  await expect(page.locator(BOXES)).toHaveCount(5);
  // Added boxes stand in the order of their fresh names, not the order they were added: the pasted one is the other.
  const pasted = page.locator(
    `${PAGE_ONE} [data-pdf-text-box^="n:"]:not([data-pdf-text-box="${sourceName}"])`,
  );
  await expect(pasted).toBeFocused();
  const landed = (await pasted.boundingBox())!;
  expect(landed.x).toBeGreaterThan(at.x + 5);
  expect(landed.y).toBeGreaterThan(at.y + 5);
  await page.screenshot({ path: test.info().outputPath('pdf-text-box-pasted.png') });

  await (await officeMenuItem(page, ['Edit', 'Duplicate'])).click();
  await expect(page.locator(BOXES)).toHaveCount(6);

  await chooseMode(page, 'Reviewing');
  const words = wordsOf(await downloadedPdf(page)).filter(({ word }) => word === 'Copied');
  expect(words).toHaveLength(3);

  await page.keyboard.press('ControlOrMeta+z');
  await chooseEditing(page);
  await expect(page.locator(BOXES)).toHaveCount(5);
  expectNoPageErrors(pageErrors);
});

// "Boxes as objects": A box of the file's own. Its copy is an added box in the nearest LiveDoc font, said once, its
// words the size they were; cut, it goes and comes back where it stood.
test('a box of the file’s own is copied in the nearest LiveDoc font, and cut', async ({
  page,
  context,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const bytes = await columnsPdf();
  await dropPdf(page, 'Two columns.pdf', bytes);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  await expect(page.locator(BOXES)).toHaveCount(3);
  const underWords = (file: Uint8Array) => wordsOf(file).filter(({ word }) => word === 'under');
  const [own] = underWords(bytes);

  const heading = page.locator(BOXES).first();
  await heading.click();
  await page.keyboard.press('Escape');
  await expect(heading).toBeFocused();
  await page.keyboard.press('ControlOrMeta+c');
  const said = page.getByText('The copy uses Arimo, because a PDF’s own fonts can’t be copied');
  await expect(said).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain('livedoc.pdf-content');
  await (await officeMenuItem(page, ['Edit', 'Paste'])).click();
  await expect(page.locator(BOXES)).toHaveCount(4);
  await page.waitForTimeout(1_000);
  await page.screenshot({
    path: test.info().outputPath('pdf-text-box-own-copied.png'),
    animations: 'disabled',
  });

  // Both headings are in the file: as large as each other, the copy a step down.
  const copied = underWords(await downloadedPdf(page)).toSorted((a, b) => a.top - b.top);
  expect(copied).toHaveLength(2);
  expect(Math.abs(copied[1]!.wide - own!.wide)).toBeLessThan(1);
  expect(copied[1]!.top - copied[0]!.top).toBeGreaterThan(5);

  // Undone, the box cut goes from the page, and pasted stands where it stood.
  await page.locator(BOXES).last().press('ControlOrMeta+z');
  await expect(page.locator(BOXES)).toHaveCount(3);
  await heading.click();
  await page.keyboard.press('Escape');
  await expect(heading).toBeFocused();
  await page.keyboard.press('ControlOrMeta+x');
  await expect(page.locator(BOXES)).toHaveCount(2);
  await (await officeMenuItem(page, ['Edit', 'Paste'])).click();
  await expect(page.locator(BOXES)).toHaveCount(3);
  const pasted = underWords(await downloadedPdf(page));
  expect(pasted).toHaveLength(1);
  // By the foot of the word: how far a font reaches above its line is its own.
  const foot = ({ top, high }: { top: number; high: number }) => top + high;
  expect(Math.abs(foot(pasted[0]!) - foot(own!))).toBeLessThan(1);
  expectNoPageErrors(pageErrors);
});
