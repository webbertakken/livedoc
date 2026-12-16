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
  withEditing,
} from './pdf-document-pages';
import { officeMenuItem } from './office-menus';

// Formatting (docs/specs/035-pdf-documents/editing-text.md "Formatting"): with the caret in a text box, the toolbar,
// Format > Text and a text document's keys change the selection, or the whole box with nothing selected. Focus in the
// toolbar keeps the box open; the format is drawn by the engine and written into the downloaded file.

/** Each word of a PDF's first page with its height, as poppler reads them. */
function wordHeights(bytes: Uint8Array): Map<string, number> {
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-text-format-')), 'formatted.pdf');
  writeFileSync(file, bytes);
  const html = execFileSync('pdftotext', ['-f', '1', '-l', '1', '-bbox', file, '-'], {
    encoding: 'utf8',
  });
  const heights = new Map<string, number>();
  for (const [, yMin, yMax, word] of html.matchAll(
    /<word xMin="[\d.]+" yMin="([\d.]+)" xMax="[\d.]+" yMax="([\d.]+)">([^<]+)<\/word>/g,
  ))
    heights.set(word!, Number(yMax) - Number(yMin));
  return heights;
}

const BOXES = `${PAGE_ONE} [data-pdf-text-box]`;
const FIELD = `${PAGE_ONE} [data-pdf-text-field]`;

test('formatting a text box from the toolbar, the menu and the keys, written into the file', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const bytes = await columnsPdf();
  const heightBefore = wordHeights(bytes).get('heading')!;
  await dropPdf(page, 'Two columns.pdf', bytes);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  const toolbar = page.getByRole('toolbar', { name: 'Toolbar' });
  const size = toolbar.getByRole('combobox', { name: 'Font size' });

  const heading = page.locator(BOXES).first();
  const before = (await heading.boundingBox())!;
  await heading.click({ position: { x: 4, y: before.height / 2 } });
  const field = page.locator(FIELD);
  await expect(field).toBeFocused();
  await expect(size).toHaveValue(/^\d+(\.\d)?$/);

  // The toolbar's size, with nothing selected, sets the whole box: it grows, and the caret's field is focused again.
  await size.fill('24');
  await size.press('Enter');
  await expect(field).toBeFocused();
  await expect(size).toHaveValue('24');
  await expect
    .poll(async () => (await heading.boundingBox())!.height)
    .toBeGreaterThan(before.height * 1.5);

  // A text document's keys: underline and centre the box.
  await page.keyboard.press('ControlOrMeta+u');
  await page.keyboard.press('ControlOrMeta+Shift+e');
  await expect(toolbar.getByRole('button', { name: 'Underline' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // Format > Text > Strikethrough reaches the box the caret was in: the menu's focus keeps it open.
  const underlined = await page.locator(PAGE_ONE).screenshot();
  await (await officeMenuItem(page, ['Format', 'Text', 'Strikethrough'])).click();
  await expect(field).toBeFocused();
  await expect
    .poll(async () => (await page.locator(PAGE_ONE).screenshot()).equals(underlined))
    .toBe(false);
  await expect(await officeMenuItem(page, ['Format', 'Text', 'Strikethrough'])).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.screenshot({ path: test.info().outputPath('pdf-text-format.png') });

  // A press on the page's ground leaves the box; the file holds the heading at its new size.
  await page.keyboard.press('Escape');
  await chooseMode(page, 'Reviewing');
  const formatted = await downloadedPdf(page);
  expect(wordHeights(formatted).get('heading')!).toBeGreaterThan(heightBefore * 1.6);
  expectNoPageErrors(pageErrors);
});

/** Each word of a PDF's first page with its box, as poppler reads them, in reading order. */
function wordBoxes(bytes: Uint8Array): { word: string; x: number; y: number; width: number }[] {
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-text-spacing-')), 'spaced.pdf');
  writeFileSync(file, bytes);
  const html = execFileSync('pdftotext', ['-f', '1', '-l', '1', '-bbox', file, '-'], {
    encoding: 'utf8',
  });
  return [
    ...html.matchAll(
      /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="[\d.]+">([^<]+)<\/word>/g,
    ),
  ].map(([, xMin, yMin, xMax, word]) => ({
    word: word!,
    x: Number(xMin),
    y: Number(yMin),
    width: Number(xMax) - Number(xMin),
  }));
}

/** The left column's first word and its last line's top, in the file. */
function leftColumn(bytes: Uint8Array) {
  const words = wordBoxes(bytes).filter((each) => each.x < 300);
  const lefts = words.filter((each) => each.word === 'Left');
  return { first: lefts[0]!, lastTop: Math.max(...lefts.map((each) => each.y)) };
}

// editing-text.md "The Spacing panel": Format > Spacing opens the side panel for the caret's box; its fields set the
// box's line spacing and its characters' scale, focus staying in the panel and the box open; it follows the caret;
// Escape closes it and puts the caret back. Written into the downloaded file.
test('spacing a text box from the Spacing panel, written into the file', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const bytes = await columnsPdf();
  const was = leftColumn(bytes);
  await dropPdf(page, 'Two columns.pdf', bytes);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  // Format > Spacing opens the panel, which asks for a caret until one stands in a box; it then follows it.
  await (await officeMenuItem(page, ['Format', 'Spacing'])).click();
  const panel = page.getByRole('complementary', { name: 'Spacing' });
  await expect(panel.getByText('Place the caret in a text box to set its spacing.')).toBeVisible();
  const column = page.locator(BOXES).nth(1);
  await column.click({ position: { x: 4, y: 4 } });
  const before = (await column.boundingBox())!;
  const field = page.locator(FIELD);
  await expect(field).toBeFocused();

  // A press in the panel keeps the box open.
  const line = panel.getByLabel('Line spacing');
  await line.click();
  await expect(line).toBeFocused();
  await expect(line).toHaveValue('');
  await expect(panel.getByLabel('Horizontal scale')).toHaveValue('100');

  // Twice single: the column's twelve lines grow apart; focus stays in the panel.
  await line.fill('2');
  await line.press('Enter');
  await expect(line).toBeFocused();
  await expect
    .poll(async () => (await column.boundingBox())!.height)
    .toBeGreaterThan(before.height * 1.4);
  const spaced = (await column.boundingBox())!.height;
  // Wider characters: the box keeps its width, its lines wrap, and it grows taller again.
  const scale = panel.getByLabel('Horizontal scale');
  await scale.fill('150');
  await scale.press('Tab');
  await expect(scale).toHaveValue('150');
  await expect.poll(async () => (await column.boundingBox())!.height).toBeGreaterThan(spaced * 1.2);
  await page.screenshot({ path: test.info().outputPath('pdf-text-spacing.png') });

  // Escape on an unchanged field closes the panel and puts the caret back in its box.
  await panel.getByLabel('Space before').press('Escape');
  await expect(panel).toBeHidden();
  await expect(field).toBeFocused();

  await page.keyboard.press('Escape');
  await chooseMode(page, 'Reviewing');
  const written = leftColumn(await downloadedPdf(page));
  expect(written.lastTop - written.first.y).toBeGreaterThan((was.lastTop - was.first.y) * 1.4);
  expect(written.first.width).toBeGreaterThan(was.first.width * 1.3);
  expectNoPageErrors(pageErrors);
});
