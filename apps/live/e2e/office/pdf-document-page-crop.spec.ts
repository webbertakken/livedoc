import type { Page } from '@playwright/test';
import { pageCropBoxesOf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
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
