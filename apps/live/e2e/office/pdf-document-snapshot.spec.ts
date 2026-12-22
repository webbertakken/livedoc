import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { dragAcrossFirstLine, dropPdf, PAGE_ONE, pageOneDrawn } from './pdf-document-pages';

// Edit > Take a snapshot (docs/specs/035-pdf-documents/reading-surface.md "Edit"): a box dragged on a page put on the
// clipboard as a PNG the size the box shows at, the box kept a moment with "Snapshot copied", said politely; a box on
// no page says so.

/** The picture on the clipboard: its size, how many of its pixels are dark, and how many a highlight's yellow. */
const clipboardPicture = (page: import('@playwright/test').Page) =>
  page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    if (!item?.types.includes('image/png')) return null;
    const bitmap = await createImageBitmap(await item.getType('image/png'));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    let dark = 0;
    let yellow = 0;
    for (let at = 0; at < data.length; at += 4) {
      if (data[at]! < 128) dark += 1;
      if (data[at]! > 200 && data[at + 1]! > 180 && data[at]! - data[at + 2]! > 50) yellow += 1;
    }
    return { width: bitmap.width, height: bitmap.height, dark, yellow };
  });

test('Take a snapshot copies the area dragged over a page as a picture', async ({
  page,
  context,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Snapshot.pdf', await textPdf(3));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  const pages = page.locator('[data-pdf-pages]');

  // Edit > Take a snapshot takes the tool: a crosshair over the pages, the item checked.
  await (await officeMenuItem(page, ['Edit', 'Take a snapshot'])).click();
  await expect(pages).toHaveAttribute('data-pdf-area-tool', 'snapshot');
  await expect(await officeMenuItem(page, ['Edit', 'Take a snapshot'])).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.keyboard.press('Escape');
  await expect(pages).toHaveAttribute('data-pdf-area-tool', 'snapshot');

  // A box dragged round the first line: dashed while dragged, then copied, the box kept with "Snapshot copied".
  // The first line is 72 points in and its middle 68 down (pdf-document-pages.ts).
  const sheet = (await first.boundingBox())!;
  const scale = sheet.width / 612;
  const from = { x: Math.round(sheet.x + 50 * scale), y: Math.round(sheet.y + 40 * scale) };
  const to = { x: from.x + 300, y: from.y + 70 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await expect(page.locator('[data-pdf-area-box="snapshot"]')).toBeVisible();
  await page.mouse.up();
  const copied = page.locator('[data-pdf-area-box="snapshot"][data-pdf-area-done]');
  await expect(copied).toContainText('Snapshot copied');
  await expect(page.locator('[data-pdf-snapshot-said]')).toHaveText('Snapshot copied');
  await page.screenshot({ path: test.info().outputPath('pdf-snapshot-copied-dark.png') });
  const picture = await clipboardPicture(page);
  // The size the box shows at, give or take the page's part of a pixel.
  expect(picture!.width).toBeGreaterThanOrEqual(300);
  expect(picture!.width).toBeLessThanOrEqual(301);
  expect(picture!.height).toBeGreaterThanOrEqual(70);
  expect(picture!.height).toBeLessThanOrEqual(71);
  // The first line's words are on it, drawn dark on light paper.
  expect(picture!.dark).toBeGreaterThan(50);
  await expect(copied).toHaveCount(0, { timeout: 5_000 });
  await expect(page.locator('[data-pdf-snapshot-said]')).toHaveText('');

  // Light, a second snapshot: the tool stays in hand.
  await page.emulateMedia({ colorScheme: 'light' });
  await page.mouse.move(from.x, from.y + 100);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y + 100, { steps: 6 });
  await page.mouse.up();
  await expect(copied).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-snapshot-copied-light.png') });
  await page.emulateMedia({ colorScheme: 'dark' });

  // A box beside the page says so and copies nothing new.
  const view = (await pages.boundingBox())!;
  expect(sheet.x - view.x).toBeGreaterThan(6);
  await page.mouse.move(view.x + 2, view.y + 200);
  await page.mouse.down();
  await page.mouse.move(sheet.x - 2, view.y + 260, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByText('Drag over a page to take a snapshot.')).toBeVisible();

  // V puts the tool down.
  await pages.focus();
  await page.keyboard.press('v');
  await expect(pages).not.toHaveAttribute('data-pdf-area-tool');

  expectNoPageErrors(pageErrors);
});

// reading-surface.md "Edit": the live marks are drawn over a snapshot only while View > Marks shows them.
test('a snapshot leaves out the marks View > Marks hides', async ({
  page,
  context,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Marked.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  const pages = page.locator('[data-pdf-pages]');

  // A highlight across the first line.
  await pages.focus();
  await page.keyboard.press('u');
  await dragAcrossFirstLine(page, first, { from: 2, to: 120 });
  await expect(page.locator(`${PAGE_ONE} [data-pdf-mark]`)).toHaveCount(1);
  await page.keyboard.press('v');

  const sheet = (await first.boundingBox())!;
  const scale = sheet.width / 612;
  const from = { x: Math.round(sheet.x + 50 * scale), y: Math.round(sheet.y + 40 * scale) };
  const snap = async () => {
    await (await officeMenuItem(page, ['Edit', 'Take a snapshot'])).click();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 300, from.y + 70, { steps: 6 });
    await page.mouse.up();
    await expect(page.locator('[data-pdf-snapshot-said]')).toHaveText('Snapshot copied');
    const picture = await clipboardPicture(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-pdf-snapshot-said]')).toHaveText('', { timeout: 5_000 });
    return picture!;
  };

  // Shown: the highlight is on the snapshot.
  expect((await snap()).yellow).toBeGreaterThan(200);
  // Hidden: the words are, the highlight is not.
  await pages.focus();
  await page.keyboard.press('ControlOrMeta+Shift+8');
  await expect(page.locator(`${PAGE_ONE} [data-pdf-mark]`)).toHaveCount(0);
  const hidden = await snap();
  expect(hidden.dark).toBeGreaterThan(50);
  expect(hidden.yellow).toBe(0);
  expectNoPageErrors(pageErrors);
});
