import type { Page } from '@playwright/test';
import { pageTurnsOf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// Turning pages in the file (docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and resizing"): in
// Editing Pages > Rotate turns the page in view for everyone, said politely, one undo step; the thumbnail shows it
// turned, and the downloaded file holds the turn.

const thumbnail = (page: Page, at: number) =>
  page.getByRole('complementary', { name: 'Thumbnails' }).locator(`[data-pdf-thumbnail="${at}"]`);

/** Whether a page's thumbnail lies wider than it is tall. */
const lying = async (page: Page, at: number) => {
  const box = (await thumbnail(page, at).locator('canvas').boundingBox())!;
  return box.width > box.height;
};

test('Pages > Rotate turns the page in view in the file, one undo step, and downloads turned', async ({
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
  await thumbnail(page, 2).click();
  expect(await lying(page, 2)).toBe(false);

  await (await officeMenuItem(page, ['Pages', 'Rotate', 'Clockwise'])).click();
  await expect(page.locator('[data-pdf-pages-turned-said]')).toHaveText('Page 2 turned clockwise.');
  await expect.poll(() => lying(page, 2)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('pdf-page-turned.png') });
  expect(await pageTurnsOf(new Uint8Array(await downloadedPdf(page)))).toEqual([0, 90, 0]);

  await (await officeMenuItem(page, ['Pages', 'Rotate', 'Half turn'])).click();
  expect(await pageTurnsOf(new Uint8Array(await downloadedPdf(page)))).toEqual([0, 270, 0]);

  // One undo step takes the half turn back.
  await (await officeMenuItem(page, ['Edit', 'Undo'])).click();
  expect(await pageTurnsOf(new Uint8Array(await downloadedPdf(page)))).toEqual([0, 90, 0]);
  expectNoPageErrors(pageErrors);
});
