import type { Page } from '@playwright/test';
import { pageTextsOf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// Moving pages (docs/specs/035-pdf-documents/organising-pages.md "Moving and duplicating", "Keyboard and
// accessibility", "In the file"): in Editing a thumbnail dragged to a gap moves its page there, said politely; Pages >
// Move to… moves the page in view by its number; each is one undo step; and the downloaded file holds the pages in the
// order shown.

const thumbnails = (page: Page) => page.getByRole('complementary', { name: 'Thumbnails' });
const thumbnail = (page: Page, at: number) =>
  thumbnails(page).locator(`[data-pdf-thumbnail="${at}"]`);

/** Each page's number as its text says it ("Page 3"), in the downloaded file's order. */
async function downloadedOrder(page: Page): Promise<string[]> {
  const texts = await pageTextsOf(new Uint8Array(await downloadedPdf(page)));
  return texts.map((text) => /Page (\d)/.exec(text)?.[1] ?? '?');
}

/** The pages' names as the thumbnails show them, top to bottom. */
const shownOrder = (page: Page) =>
  thumbnails(page)
    .locator('[data-pdf-thumbnail-page]')
    .evaluateAll((buttons) =>
      buttons.map((button) => button.getAttribute('data-pdf-thumbnail-page')),
    );

test('pages are moved by a thumbnail’s drag and by Move to…, each one undo step, and downloaded in order', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Six pages.pdf', await textPdf(6));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await page
    .getByRole('toolbar', { name: 'Panels' })
    .getByRole('button', { name: 'Thumbnails' })
    .click();
  await expect(thumbnail(page, 4)).toHaveAttribute('data-pdf-thumbnail-drawn', 'true', {
    timeout: 15_000,
  });
  const stored = await shownOrder(page);
  expect(stored).toHaveLength(6);

  // Reviewing moves nothing: a thumbnail is no drag source there.
  await expect(thumbnail(page, 4)).not.toHaveAttribute('draggable', 'true');

  // Editing: page 4's thumbnail dragged onto the top half of page 1's lands it first, a line showing the gap.
  await chooseEditing(page);
  await expect(thumbnail(page, 4)).toHaveAttribute('draggable', 'true');
  const target = (await thumbnail(page, 1).boundingBox())!;
  await thumbnail(page, 4).dragTo(thumbnail(page, 1), {
    targetPosition: { x: target.width / 2, y: 8 },
  });
  await expect
    .poll(() => shownOrder(page))
    .toEqual([stored[3], stored[0], stored[1], stored[2], stored[4], stored[5]]);
  await expect(page.locator('[data-pdf-pages-said]')).toHaveText('Page moved to the start.');
  await expect(thumbnail(page, 1)).toHaveAttribute('data-pdf-thumbnail-drawn', 'true', {
    timeout: 15_000,
  });
  await page.screenshot({ path: test.info().outputPath('pdf-page-moved.png') });
  expect(await downloadedOrder(page)).toEqual(['4', '1', '2', '3', '5', '6']);

  // One undo step takes the move back, the view on the moved page where it stands again: page 4.
  await (await officeMenuItem(page, ['Edit', 'Undo'])).click();
  await expect.poll(() => shownOrder(page)).toEqual(stored);
  await expect(thumbnail(page, 4)).toHaveAttribute('aria-current', 'page');

  // Pages > Move to…: the page in view, page 4, goes to page 3; a number that names no page is said so.
  await (await officeMenuItem(page, ['Pages', 'Move to…'])).click();
  const dialog = page.getByRole('dialog', { name: 'Move page 4' });
  const field = dialog.getByLabel('To page');
  await field.fill('9');
  await dialog.getByRole('button', { name: 'Move' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('There is no page 9. This PDF has 6 pages.');
  await page.screenshot({ path: test.info().outputPath('pdf-page-move-to.png') });
  await field.fill('3');
  await field.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect
    .poll(() => shownOrder(page))
    .toEqual([stored[0], stored[1], stored[3], stored[2], stored[4], stored[5]]);
  await expect(page.locator('[data-pdf-pages-said]')).toHaveText('Page moved to page 3.');
  await expect(thumbnail(page, 3)).toHaveAttribute('aria-current', 'page');
  expect(await downloadedOrder(page)).toEqual(['1', '2', '4', '3', '5', '6']);
  expectNoPageErrors(pageErrors);
});
