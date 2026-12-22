import type { Page } from '@playwright/test';
import {
  fileAnnotationsOf,
  fileLinksOf,
  pageMediaBoxesOf,
  pageTextsOf,
  scalingPdf,
  textPdf,
} from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  downloadedPdf,
  dragAcrossFirstLine,
  dropPdf,
  PAGE_ONE,
  pageOneDrawn,
  sha256,
} from './pdf-document-pages';
import { keptFiles, rowMenu, savedStates } from './pdf-this-browser';

// Scaling a page's content (docs/specs/035-pdf-documents/organising-pages.md "Scaling a page's content"): Resize pages'
// Scale to fit makes a page smaller with everything on it, for everyone, a mark and its comment kept; in This Browser
// the file kept here is the one replaced; and a header added with "Shrink the page to make room" (document-tools.md)
// stands over a page made smaller under it. The version kept before says "Pages scaled".

const resizing = (page: Page) => page.getByRole('dialog', { name: 'Resize pages' });
const highlights = (page: Page) => page.locator(`${PAGE_ONE} [data-pdf-mark-kind="highlight"]`);

async function openedPdf(page: Page, name: string, bytes: Uint8Array) {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, name, bytes);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  return pageOneDrawn(page);
}

/** The first line highlighted, with a comment on it. */
async function commented(page: Page, first: Awaited<ReturnType<typeof pageOneDrawn>>) {
  await dragAcrossFirstLine(page, first, { from: 2, to: 120 });
  await page.keyboard.press('Control+Alt+M');
  const draft = page.getByRole('group', { name: 'New comment' });
  await draft.getByRole('textbox', { name: 'Add a comment' }).fill('Smaller, please');
  await draft.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(highlights(page)).toHaveCount(1);
}

/** Where the highlight stands on page one, and how wide, as shares of the page. */
async function highlightPlace(page: Page) {
  const sheet = (await page.locator(PAGE_ONE).boundingBox())!;
  const mark = (await highlights(page).first().boundingBox())!;
  return {
    left: (mark.x - sheet.x) / sheet.width,
    top: (mark.y - sheet.y) / sheet.height,
    width: mark.width / sheet.width,
  };
}

/** Page one, or every page, resized to A5 with its content scaled to fit. */
async function scaledToA5(page: Page, every: boolean, shot: string) {
  await (await officeMenuItem(page, ['Pages', 'Resize…'])).click();
  const dialog = resizing(page);
  await dialog.getByRole('combobox', { name: 'Size' }).selectOption('A5');
  if (every) await dialog.getByRole('radio', { name: 'All pages' }).check();
  await expect(dialog.getByRole('radio', { name: 'Keep its size' })).toBeChecked();
  await dialog.getByRole('radio', { name: 'Scale to fit' }).check();
  await expect(dialog).toContainText('Everything on the page is scaled with it.');
  await page.screenshot({ path: test.info().outputPath(shot), animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Resize' }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
}

const rounded = (boxes: (number[] | null)[]) =>
  boxes.map((box) => box && [Math.round(box[2]! - box[0]!), Math.round(box[3]! - box[1]!)]);

test('Scale to fit makes a page and all on it smaller, for everyone, its comment kept', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  const first = await openedPdf(page, 'Letter.pdf', await textPdf(2));
  await commented(page, first);
  const before = await highlightPlace(page);
  await chooseEditing(page);
  await scaledToA5(page, false, 'pdf-scale-to-fit-dialog.png');
  await expect(page.locator('[data-pdf-pages-resized-said]')).toHaveText('Page 1 resized.');

  // A Letter page's content fills an A5's width: its marks stand at the same share of it across.
  await expect(highlights(page)).toHaveCount(1, { timeout: 30_000 });
  await expect
    .poll(async () => (await highlightPlace(page)).width, { timeout: 30_000 })
    .toBeCloseTo(before.width, 2);
  expect((await highlightPlace(page)).left).toBeCloseTo(before.left, 2);

  const scaled = Uint8Array.from(await downloadedPdf(page));
  expect(rounded(await pageMediaBoxesOf(scaled))).toEqual([
    [420, 595],
    [612, 792],
  ]);
  const [highlight] = (await fileAnnotationsOf(scaled)).filter(({ kind }) => kind === 'Highlight');
  expect(highlight?.contents).toBe('Smaller, please');

  // The comment is on its mark still, after a reload too, and a page scaled is not undone.
  await page.reload();
  await pageOneDrawn(page);
  await expect(highlights(page)).toHaveCount(1);
  const panel = page.getByRole('complementary', { name: 'Comments' });
  if (!(await panel.isVisible())) {
    await page.locator('[data-pdf-pages]').first().focus();
    await page.keyboard.press('Control+Alt+Shift+KeyA');
  }
  await expect(panel).toContainText('Smaller, please');
  await expect(panel).not.toContainText('On flattened content');
  await page.screenshot({
    path: test.info().outputPath('pdf-scaled-comment.png'),
    animations: 'disabled',
  });

  // Version history keeps the page as it was, and says why.
  await (await officeMenuItem(page, ['File', 'Version history', 'See version history'])).click();
  const history = page.getByRole('dialog', { name: 'Version history' });
  await expect(history.getByRole('listbox', { name: 'Versions' })).toContainText('Pages scaled', {
    timeout: 30_000,
  });
  expectNoPageErrors(pageErrors);
});

test('Scale to fit carries fields, patterns and links, every page of the file', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  const stored = scalingPdf();
  await openedPdf(page, 'Drawing.pdf', stored);
  await chooseEditing(page);
  await page.screenshot({
    path: test.info().outputPath('pdf-scale-before.png'),
    animations: 'disabled',
  });
  await scaledToA5(page, true, 'pdf-scale-every-page-dialog.png');
  await expect(page.locator('[data-pdf-pages-resized-said]')).toHaveText('2 pages resized.');
  await pageOneDrawn(page);
  await page.waitForTimeout(1_000);
  await page.screenshot({
    path: test.info().outputPath('pdf-scale-after.png'),
    animations: 'disabled',
  });
  const scaled = Uint8Array.from(await downloadedPdf(page));
  expect(rounded(await pageMediaBoxesOf(scaled))).toEqual([
    [420, 595],
    [420, 595],
  ]);
  const kinds = async (bytes: Uint8Array) =>
    (await fileAnnotationsOf(bytes)).map(({ kind }) => kind);
  expect(await kinds(scaled)).toEqual(await kinds(stored));
  expect(await fileLinksOf(scaled)).toHaveLength((await fileLinksOf(stored)).length);
  expectNoPageErrors(pageErrors);
});

test('Scale to fit in This Browser replaces the file kept here, promising no version history', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  const stored = await textPdf(1);
  const first = await openedPdf(page, 'Kept here.pdf', stored);
  await commented(page, first);
  await expect(page.locator('[data-save-status]').first()).toHaveAttribute(
    'data-save-status',
    'saved',
  );
  const id = new URL(page.url()).pathname.split('/')[2]!;
  await page.goto('/explorer/all');
  await rowMenu(page, 'Kept here', 'Take Offline');
  await page.getByRole('button', { name: 'Take Offline', exact: true }).click();
  await expect.poll(() => savedStates(page, id), { timeout: 30_000 }).toBe(1);
  await page.goto(`/document/${id}`);
  await pageOneDrawn(page);
  await chooseEditing(page);
  await (await officeMenuItem(page, ['Pages', 'Resize…'])).click();
  await resizing(page).getByRole('radio', { name: 'Scale to fit' }).check();
  await expect(resizing(page)).toContainText("Undo can't take this back.");
  await expect(resizing(page)).not.toContainText('version history');
  await resizing(page).getByRole('button', { name: 'Cancel' }).click();

  await scaledToA5(page, false, 'pdf-scale-this-browser-dialog.png');
  await expect(highlights(page)).toHaveCount(1, { timeout: 30_000 });
  await expect
    .poll(() => keptFiles(page), { timeout: 30_000 })
    .toEqual([expect.not.stringMatching(sha256(stored))]);
  const scaled = Uint8Array.from(await downloadedPdf(page));
  expect(rounded(await pageMediaBoxesOf(scaled))).toEqual([[420, 595]]);
  expectNoPageErrors(pageErrors);
});

test('a header added with the page shrunk to make room stands over it', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await openedPdf(page, 'Report.pdf', scalingPdf());
  await chooseEditing(page);
  await (await officeMenuItem(page, ['Insert', 'Header and footer', 'Add…'])).click();
  const dialog = page.getByRole('dialog', { name: 'Add header and footer' });
  await dialog.getByRole('textbox', { name: 'Header, left' }).fill('Annual report');
  await dialog.getByRole('textbox', { name: 'Footer, centre' }).fill('Page <<page>>');
  const shrink = dialog.getByRole('checkbox', { name: 'Shrink the page to make room' });
  await expect(shrink).not.toBeChecked();
  await shrink.check();
  await expect(dialog).toContainText('Everything on the page is made smaller.');
  await page.waitForTimeout(1_000);
  await page.screenshot({
    path: test.info().outputPath('pdf-shrink-dialog.png'),
    animations: 'disabled',
  });
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect(page.locator('[data-pdf-header-said]')).toHaveText('Header and footer added.');
  await pageOneDrawn(page);
  await page.waitForTimeout(1_000);
  await page.screenshot({
    path: test.info().outputPath('pdf-shrunk-page.png'),
    animations: 'disabled',
  });

  const written = Uint8Array.from(await downloadedPdf(page));
  // The pages keep their sheet, which this file names for all of them at once.
  expect(await pageMediaBoxesOf(written)).toEqual([null, null]);
  const texts = await pageTextsOf(written);
  expect(texts[0]).toContain('Annual report');
  expect(texts[1]).toContain('Page 2');

  // The set is the file's own now: Update opens it, and offers no second shrinking.
  await (await officeMenuItem(page, ['Insert', 'Header and footer', 'Update…'])).click();
  const update = page.getByRole('dialog', { name: 'Update header and footer' });
  await expect(update.getByRole('textbox', { name: 'Header, left' })).toHaveValue('Annual report');
  await expect(update.getByRole('checkbox', { name: 'Shrink the page to make room' })).toHaveCount(
    0,
  );
  expectNoPageErrors(pageErrors);
});
