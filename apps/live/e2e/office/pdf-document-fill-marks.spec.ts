import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { combFormPdf, flatFormPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { dropPdf, PAGE_ONE, pageOneDrawn } from './pdf-document-pages';

// Fill marks end to end (docs/specs/035-pdf-documents/fields.md "A PDF with no fields", "Placing a fill mark"): the
// toolbar's Fill mark holds the fill marks; the first taken on a PDF with no fields says so once per document; a press
// places a Tick sized to the page's box it lands in, a Circle around one, a Line on the press; undo takes one back;
// the notice's Text takes the fill marks' Text; the download holds each as its kind, named by its subject.

const PAGE_WIDTH_PT = 612;
const PAGE_HEIGHT_PT = 792;

/** A press on page one at a point in page points, from its bottom left as the file has it. */
async function pressAtPoint(page: Page, first: Locator, [x, y]: [number, number]) {
  const box = (await first.boundingBox())!;
  await page.mouse.click(
    box.x + (box.width * x) / PAGE_WIDTH_PT,
    box.y + box.height * (1 - y / PAGE_HEIGHT_PT),
  );
}

test('fill marks are placed on a flat form, sized to its boxes, and leave as their kinds', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const stored = flatFormPdf();
  await dropPdf(page, 'Flat form.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  const tool = page.locator('[data-pdf-tool]');
  const notice = page.getByRole('status').filter({ hasText: 'This PDF has no fields.' });
  await expect(notice).toHaveCount(0);

  // The toolbar's Fill mark takes the Tick, and the notice says once that the PDF has no fields; no Colour is offered.
  const control = page.getByRole('button', { name: 'Fill mark: Tick', exact: true });
  await control.click();
  await expect(tool).toHaveAttribute('data-pdf-tool', 'fill-tick');
  await expect(control).toHaveAttribute('aria-pressed', 'true');
  await expect(notice).toHaveText(/This PDF has no fields\. Use Text and Tick to fill it in\./);
  await expect(page.getByRole('button', { name: 'Colour', exact: true })).toHaveCount(0);

  // A press in the 14-point tick box places a Tick inside it, the tool still in hand.
  await pressAtPoint(page, first, [307, 607]);
  const ticks = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="drawing"]`);
  await expect(ticks).toHaveCount(1);
  const tickBox = (await ticks.first().boundingBox())!;
  const pageBox = (await first.boundingBox())!;
  const perPoint = pageBox.width / PAGE_WIDTH_PT;
  expect(tickBox.width / perPoint).toBeLessThan(14);
  await expect(tool).toHaveAttribute('data-pdf-tool', 'fill-tick');

  // The chevron's Circle rings the 20-point box; Insert > Fill marks > Line is placed on a press in no box.
  await page.getByRole('button', { name: 'Fill mark: Tick styles' }).click();
  await page.getByRole('menuitemradio', { name: 'Circle' }).click();
  await expect(tool).toHaveAttribute('data-pdf-tool', 'fill-circle');
  await pressAtPoint(page, first, [310, 460]);
  const circles = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="ellipse"]`);
  await expect(circles).toHaveCount(1);
  await (await officeMenuItem(page, ['Insert', 'Fill marks', 'Line'])).click();
  await expect(tool).toHaveAttribute('data-pdf-tool', 'fill-line');
  await pressAtPoint(page, first, [420, 650]);
  const lines = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="line"]`);
  await expect(lines).toHaveCount(1);
  await page.waitForTimeout(1_500);
  await page.screenshot({ path: test.info().outputPath('pdf-fill-marks.png') });

  // Undo takes the Line back; redo places it again.
  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(lines).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(lines).toHaveCount(1);

  // The notice's Text takes the fill marks' Text and goes.
  await notice.getByRole('button', { name: 'Text', exact: true }).click();
  await expect(tool).toHaveAttribute('data-pdf-tool', 'fill-text');
  await expect(notice).toHaveCount(0);

  // Downloaded: a valid PDF holding the Tick as Ink and the Circle as a Circle, each named by its subject.
  const item = await officeMenuItem(page, ['File', 'Download', 'PDF']);
  const [download] = await Promise.all([page.waitForEvent('download'), item.click()]);
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-fill-marks-')), 'Flat form.pdf');
  await download.saveAs(file);
  const added = readFileSync(file).subarray(stored.length).toString('latin1');
  for (const entry of ['/Ink', '/Subj (Tick)', '/Circle', '/Subj (Circle)', '/Line'])
    expect(added).toContain(entry);
  execFileSync('qpdf', ['--check', file], { stdio: 'pipe' });

  // Opened again, the notice is not said a second time for this document.
  await page.reload();
  await pageOneDrawn(page);
  await page.getByRole('button', { name: 'Fill mark: Text', exact: true }).click();
  await expect(tool).toHaveAttribute('data-pdf-tool', 'fill-text');
  await expect(notice).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});

// fields.md "Placing a fill mark": Text: a press over the underline opens a Text on it, in the face and size of the
// page's nearest text; the notice's Text takes it; the download holds it as a FreeText.
test('the fill marks’ Text sits on the line it is pressed over, in the page’s own face', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const stored = flatFormPdf();
  await dropPdf(page, 'Flat form text.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  const tool = page.locator('[data-pdf-tool]');

  // The notice's Text takes the fill marks' Text.
  await page.getByRole('button', { name: 'Fill mark: Tick', exact: true }).click();
  const notice = page.getByRole('status').filter({ hasText: 'This PDF has no fields.' });
  await notice.getByRole('button', { name: 'Text', exact: true }).click();
  await expect(tool).toHaveAttribute('data-pdf-tool', 'fill-text');

  // A press just over the underline opens a Text on it, in Roboto Serif at the label's 14 points.
  await pressAtPoint(page, first, [200, 512]);
  const box = page.locator('[data-pdf-typing="text"]');
  await expect(box).toBeFocused();
  const font = await box.evaluate((element) => getComputedStyle(element).fontFamily);
  expect(font).toContain('LiveDoc Roboto Serif');
  const placed = (await box.boundingBox())!;
  const pageBox = (await first.boundingBox())!;
  const perPoint = pageBox.width / PAGE_WIDTH_PT;
  // Its bottom on the line, 500 points up the page.
  expect(
    Math.abs(placed.y + placed.height - (pageBox.y + (PAGE_HEIGHT_PT - 500) * perPoint)),
  ).toBeLessThan(2);
  await page.keyboard.type('Ada Lovelace');
  await page.locator(PAGE_ONE).click({ position: { x: 5, y: 5 } });
  const texts = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="text"]`);
  await expect(texts).toHaveCount(1);
  await page.waitForTimeout(1_500);
  await page.screenshot({ path: test.info().outputPath('pdf-fill-text.png') });

  // Downloaded: a FreeText in Roboto Serif.
  const item = await officeMenuItem(page, ['File', 'Download', 'PDF']);
  const [download] = await Promise.all([page.waitForEvent('download'), item.click()]);
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-fill-text-')), 'Flat form text.pdf');
  await download.saveAs(file);
  const added = readFileSync(file).subarray(stored.length).toString('latin1');
  for (const entry of ['/FreeText', 'RobotoSerif']) expect(added).toContain(entry);
  execFileSync('qpdf', ['--check', file], { stdio: 'pipe' });
  expectNoPageErrors(pageErrors);
});

// fields.md "Comb spacing": a press in a row of boxes opens the fill Text combed, a letter a box; Select's right handle
// spreads the letters wider; the download carries the comb as its DS.
test('the fill marks’ Text is combed into a row of boxes, and its right handle spaces it', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const stored = combFormPdf();
  await dropPdf(page, 'Comb form.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  const tool = page.locator('[data-pdf-tool]');
  // The notice's Text takes the fill marks' Text.
  await page.getByRole('button', { name: 'Fill mark: Tick', exact: true }).click();
  const notice = page.getByRole('status').filter({ hasText: 'This PDF has no fields.' });
  await notice.getByRole('button', { name: 'Text', exact: true }).click();
  await expect(tool).toHaveAttribute('data-pdf-tool', 'fill-text');

  // A press in the first of the six 18-point boxes opens a Text a box wide, a letter a box once typed.
  await pressAtPoint(page, first, [81, 610]);
  const box = page.locator('[data-pdf-typing="text"]');
  await expect(box).toBeFocused();
  await page.keyboard.type('AB12CD');
  await page.waitForTimeout(500);
  await page.screenshot({ path: test.info().outputPath('pdf-fill-comb-typing.png') });
  await page.keyboard.press('Escape');
  const text = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="text"]`);
  await expect(text).toHaveCount(1);
  const pageBox = (await first.boundingBox())!;
  const perPoint = pageBox.width / PAGE_WIDTH_PT;
  const middles = async () =>
    text.locator('text').evaluateAll((letters) =>
      letters.map((letter) => {
        const shown = letter.getBoundingClientRect();
        return shown.x + shown.width / 2;
      }),
    );
  const letterMiddles = await middles();
  expect(letterMiddles).toHaveLength(6);
  // Each letter in the middle of its box: box n's middle at 72 + 18n + 9 points.
  letterMiddles.forEach((x, n) =>
    expect(Math.abs((x - pageBox.x) / perPoint - (81 + 18 * n))).toBeLessThan(2),
  );
  await page.waitForTimeout(1_000);
  await page.screenshot({ path: test.info().outputPath('pdf-fill-comb.png') });

  // Select's press on it shows only its right handle; dragged 36 points on, each box is 6 points wider.
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await expect(tool).toHaveAttribute('data-pdf-tool', 'select');
  await pressAtPoint(page, first, [100, 610]);
  const handles = page.locator(`${PAGE_ONE} [data-pdf-mark-handle]`);
  await expect(handles).toHaveCount(1);
  const handle = (await page.locator(`${PAGE_ONE} [data-pdf-mark-handle="e"]`).boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 + 36 * perPoint, handle.y + handle.height / 2, {
    steps: 6,
  });
  await page.mouse.up();
  await expect
    .poll(async () => ((await middles()).at(-1)! - pageBox.x) / perPoint)
    .toBeGreaterThan(81 + 18 * 5 + 25);
  await page.waitForTimeout(1_000);
  await page.screenshot({ path: test.info().outputPath('pdf-fill-comb-spaced.png') });

  // Downloaded: a FreeText carrying its comb.
  const item = await officeMenuItem(page, ['File', 'Download', 'PDF']);
  const [download] = await Promise.all([page.waitForEvent('download'), item.click()]);
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-fill-comb-')), 'Comb form.pdf');
  await download.saveAs(file);
  const added = readFileSync(file).subarray(stored.length).toString('latin1');
  expect(added).toContain('/FreeText');
  expect(added).toMatch(/-livedoc-comb:2[345](\.\d+)?pt/);
  execFileSync('qpdf', ['--check', file], { stdio: 'pipe' });
  expectNoPageErrors(pageErrors);
});
