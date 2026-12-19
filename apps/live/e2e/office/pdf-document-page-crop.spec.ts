import type { Page } from '@playwright/test';
import { pageCropBoxesOf, pageMediaBoxesOf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  PAGE_ONE,
  chooseEditing,
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// Cropping pages (docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and resizing"): in Editing
// Pages > Crop… opens Crop pages; margins crop every page asked, said politely, one undo step; the thumbnails show the
// pages cropped, and the downloaded file holds each crop box; Remove white margins crops to what is drawn; Reset
// gives the pages their own boxes back.

const thumbnail = (page: Page, at: number) =>
  page.getByRole('complementary', { name: 'Thumbnails' }).locator(`[data-pdf-thumbnail="${at}"]`);

/** A page's thumbnail's height over its width. */
const tallness = async (page: Page, at: number) => {
  const box = (await thumbnail(page, at).locator('canvas').boundingBox())!;
  return box.height / box.width;
};

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Crop pages' });

/** 20 millimetres in points, to a hundredth. */
const TWENTY_MM = Math.round(((20 * 72) / 25.4) * 100) / 100;

const rounded = (boxes: (number[] | null)[]) =>
  boxes.map((box) => box?.map((n) => Math.round(n * 100) / 100) ?? null);

test('Pages > Crop… crops pages by margins and white margins, one undo step each, and Reset', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Three pages.pdf', await textPdf(3));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await page
    .getByRole('toolbar', { name: 'Panels' })
    .getByRole('button', { name: 'Thumbnails' })
    .click();
  await chooseEditing(page);
  const upright = await tallness(page, 1);

  await (await officeMenuItem(page, ['Pages', 'Crop…'])).click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByRole('textbox', { name: 'Top' })).toHaveValue('0');
  await dialog(page).getByRole('textbox', { name: 'Top' }).fill('20');
  await dialog(page).getByRole('textbox', { name: 'Bottom' }).fill('20');
  await dialog(page).getByRole('radio', { name: 'All pages' }).check();
  await page.screenshot({ path: test.info().outputPath('pdf-crop-pages.png') });
  await dialog(page).getByRole('button', { name: 'Crop', exact: true }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.locator('[data-pdf-pages-cropped-said]')).toHaveText('3 pages cropped.');
  await expect.poll(() => tallness(page, 1)).toBeLessThan(upright - 0.05);
  await page.screenshot({ path: test.info().outputPath('pdf-pages-cropped.png') });
  const cropped = [0, TWENTY_MM, 612, 792 - TWENTY_MM];
  expect(rounded(await pageCropBoxesOf(new Uint8Array(await downloadedPdf(page))))).toEqual([
    cropped,
    cropped,
    cropped,
  ]);

  // Remove white margins crops the page in view to its two lines of text.
  await (await officeMenuItem(page, ['Pages', 'Crop…'])).click();
  await dialog(page).getByRole('checkbox', { name: 'Remove white margins' }).check();
  await expect(dialog(page).getByRole('textbox', { name: 'Top' })).toBeDisabled();
  await dialog(page).getByRole('button', { name: 'Crop', exact: true }).click();
  await expect(page.locator('[data-pdf-pages-cropped-said]')).toHaveText('Page 1 cropped.');
  const [tight] = await pageCropBoxesOf(new Uint8Array(await downloadedPdf(page)));
  const [left = 0, , right = 0, top = 0] = tight ?? [];
  expect(left).toBeGreaterThan(60);
  expect(top).toBeLessThan(740);
  expect(right - left).toBeLessThan(300);

  // One undo step takes the white margins back.
  await (await officeMenuItem(page, ['Edit', 'Undo'])).click();
  expect(rounded(await pageCropBoxesOf(new Uint8Array(await downloadedPdf(page))))[0]).toEqual(
    cropped,
  );

  // Reset gives every page its own boxes back.
  await (await officeMenuItem(page, ['Pages', 'Crop…'])).click();
  await dialog(page).getByRole('radio', { name: 'All pages' }).check();
  await dialog(page).getByRole('button', { name: 'Reset' }).click();
  await expect(page.locator('[data-pdf-pages-cropped-said]')).toHaveText('Crop reset on 3 pages.');
  await expect.poll(() => tallness(page, 1)).toBeCloseTo(upright, 2);
  expectNoPageErrors(pageErrors);
});

test('the Crop tool: C, then a box dragged on a page opens Crop pages with its margins', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Two pages.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  await chooseEditing(page);
  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('c');
  await expect(page.locator('[data-pdf-crop-tool-said]')).toHaveText(
    'Drag a box on a page to crop it.',
  );
  const tool = page.locator(`${PAGE_ONE} [data-pdf-crop-tool]`);
  await expect(tool).toBeVisible();
  // From a quarter in on the left and a tenth down, to the middle.
  const box = (await first.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.1);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.3, { steps: 4 });
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, { steps: 4 });
  await page.screenshot({ path: test.info().outputPath('pdf-crop-tool.png') });
  await page.mouse.up();
  await expect(dialog(page)).toBeVisible();
  await expect(tool).toBeHidden();
  await expect(dialog(page).getByRole('radio', { name: 'This page' })).toBeChecked();
  // A US Letter page: 215.9 mm across, so a quarter in is near 54 mm, half is near 108 mm from the right.
  const left = Number(await dialog(page).getByRole('textbox', { name: 'Left' }).inputValue());
  const right = Number(await dialog(page).getByRole('textbox', { name: 'Right' }).inputValue());
  expect(Math.abs(left - 54)).toBeLessThan(3);
  expect(Math.abs(right - 108)).toBeLessThan(3);
  await dialog(page).getByRole('button', { name: 'Crop', exact: true }).click();
  await expect(page.locator('[data-pdf-pages-cropped-said]')).toHaveText('Page 1 cropped.');
  const [cropped, kept] = await pageCropBoxesOf(new Uint8Array(await downloadedPdf(page)));
  expect(Math.abs(cropped![0]! - 153)).toBeLessThan(9);
  expect(kept).toBeNull();
  expectNoPageErrors(pageErrors);
});

// organising-pages.md "Rotating, cropping and resizing": Resize keeps the content at its size, centred.
test('Pages > Resize… gives the page in view another size, the content centred, one undo step', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Two pages.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  await (await officeMenuItem(page, ['Pages', 'Resize…'])).click();
  const resizing = page.getByRole('dialog', { name: 'Resize pages' });
  await expect(resizing.getByRole('combobox', { name: 'Size' })).toHaveValue('Letter');
  await resizing.getByRole('combobox', { name: 'Size' }).selectOption('A3');
  await resizing.getByRole('radio', { name: 'Landscape' }).check();
  await page.screenshot({ path: test.info().outputPath('pdf-resize-pages.png') });
  await resizing.getByRole('button', { name: 'Resize' }).click();
  await expect(page.locator('[data-pdf-pages-resized-said]')).toHaveText('Page 1 resized.');
  const box = async () => (await page.locator(PAGE_ONE).boundingBox())!;
  await expect.poll(async () => (await box()).width / (await box()).height).toBeGreaterThan(1.3);
  // The content keeps its size and place: its first line, 72 points in, now starts 289 + 72 of 1,190 points across.
  const line = page.locator(`${PAGE_ONE} [data-pdf-text-box]`).first();
  const across = async () => {
    const [sheet, words] = [await box(), (await line.boundingBox())!];
    return (words.x - sheet.x) / sheet.width;
  };
  await expect.poll(across, { timeout: 15_000 }).toBeCloseTo(361 / 1190, 1);
  await expect(page.locator(PAGE_ONE)).toHaveAttribute('data-pdf-page-drawn', 'true');
  await page.screenshot({ path: test.info().outputPath('pdf-pages-resized.png') });
  const [sheet, kept] = await pageMediaBoxesOf(new Uint8Array(await downloadedPdf(page)));
  // A3 across, 1190.55 by 841.89 points, centred on the Letter page.
  expect(sheet!.map((n) => Math.round(n))).toEqual([-289, -25, 901, 817]);
  expect(kept).toEqual([0, 0, 612, 792]);
  await (await officeMenuItem(page, ['Edit', 'Undo'])).click();
  await expect.poll(async () => (await box()).width / (await box()).height).toBeLessThan(1);
  expectNoPageErrors(pageErrors);
});
