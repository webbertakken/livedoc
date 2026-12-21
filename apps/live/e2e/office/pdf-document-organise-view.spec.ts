import type { Page } from '@playwright/test';
import { pageTextsOf, pageTurnsOf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// The organise view (docs/specs/035-pdf-documents/organising-pages.md "The organise view", "Keyboard and
// accessibility"): in Editing Pages > Organise pages fills the pages' place with a grid of thumbnails; pages are
// selected by press, ⌘ and a typed range, and the toolbar's Rotate right, Delete and a drag of the selection act on
// every page selected, each one undo step; Done leaves, the reading view where it was. The Thumbnails panel's edge
// dragged right opens it too.

const grid = (page: Page) => page.getByRole('grid', { name: 'Pages' });
const cell = (page: Page, at: number) => grid(page).locator(`[data-pdf-organise-page="${at}"]`);
const toolbar = (page: Page) => page.getByRole('toolbar', { name: 'Selected pages' });

/** Each page's number as its text says it ("Page 3"), in the downloaded file's order. */
async function downloadedPages(page: Page): Promise<string[]> {
  const texts = await pageTextsOf(new Uint8Array(await downloadedPdf(page)));
  return texts.map((text) => /Page (\d)/.exec(text)?.[1] ?? '-');
}

test('the organise view selects pages and turns, moves and deletes the selection', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Five pages.pdf', await textPdf(5));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Pages', 'Organise pages'])).click();
  await expect(grid(page)).toBeVisible();
  await expect(cell(page, 1)).toHaveAttribute('aria-selected', 'true');
  await expect(cell(page, 5)).toHaveAttribute('data-pdf-organise-drawn', 'true', {
    timeout: 15_000,
  });

  // ⌘ adds page 3; Rotate right turns both, one step.
  await cell(page, 3).click({ modifiers: ['ControlOrMeta'] });
  await expect(toolbar(page).getByText('2 of 5 pages selected')).toBeVisible();
  await toolbar(page).getByRole('button', { name: 'Rotate right' }).click();
  await expect(page.locator('[data-pdf-pages-turned-said]')).toHaveText(
    '2 pages turned clockwise.',
  );
  await page.screenshot({ path: test.info().outputPath('pdf-organise-view.png') });
  expect(await pageTurnsOf(new Uint8Array(await downloadedPdf(page)))).toEqual([90, 0, 90, 0, 0]);

  // A typed range, then a drag of the selection to the end.
  const field = toolbar(page).getByRole('textbox', { name: 'Select pages' });
  await field.fill('even');
  await field.press('Enter');
  await expect(toolbar(page).getByText('2 of 5 pages selected')).toBeVisible();
  await cell(page, 2).dragTo(cell(page, 5), { targetPosition: { x: 150, y: 40 } });
  await expect.poll(() => downloadedPages(page)).toEqual(['1', '3', '5', '2', '4']);

  // Delete takes the selection, wherever it went.
  await toolbar(page).getByRole('button', { name: 'Delete' }).click();
  await expect.poll(() => downloadedPages(page)).toEqual(['1', '3', '5']);
  await (await officeMenuItem(page, ['Edit', 'Undo'])).click();
  await expect.poll(() => downloadedPages(page)).toEqual(['1', '3', '5', '2', '4']);

  // Done leaves; the reading view is back.
  await toolbar(page).getByRole('button', { name: 'Done' }).click();
  await expect(grid(page)).toHaveCount(0);
  await page.emulateMedia({ colorScheme: 'light' });
  await (await officeMenuItem(page, ['Pages', 'Organise pages'])).click();
  await expect(grid(page)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-organise-view-light.png') });
  await page.keyboard.press('Escape');
  await expect(grid(page)).toHaveCount(0);
  await page.emulateMedia({ colorScheme: 'dark' });

  // The Thumbnails panel widened: its right edge dragged right opens the organise view, the panel still open.
  await page
    .getByRole('toolbar', { name: 'Panels' })
    .getByRole('button', { name: 'Thumbnails' })
    .click();
  const edge = page.getByRole('button', { name: 'Widen Thumbnails into Organise pages' });
  const box = (await edge.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + box.height / 2, { steps: 4 });
  await expect(grid(page)).toHaveCount(0);
  await page.mouse.move(box.x + 200, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(grid(page)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-thumbnails-widened.png') });
  await toolbar(page).getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('complementary', { name: 'Thumbnails' })).toBeVisible();
  expectNoPageErrors(pageErrors);
});
