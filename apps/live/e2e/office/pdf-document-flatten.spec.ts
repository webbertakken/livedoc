import { readFileSync } from 'node:fs';
import {
  fieldNamesOf,
  fileAnnotationsOf,
  fillablePdf,
  layeredDrawingPdf,
  layerNamesOf,
  pageContentsOf,
  pageTextsOf,
  textPdf,
} from '@livedoc/pdf-documents/testing';
import type { Locator, Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  dragAcrossFirstLine,
  downloadedPdf,
  dropPdf,
  PAGE_ONE,
  pageOneDrawn,
  sha256,
} from './pdf-document-pages';
import { keptFiles, rowMenu, savedStates } from './pdf-this-browser';

// Download > PDF, flattened (docs/specs/035-pdf-documents/document-tools.md "Flattening"; files-print-and-sync.md
// "Downloading"): a copy of the bake with marks and fields written into the page content, every page, without asking;
// the document itself is unchanged.

const field = (name: string) => `${PAGE_ONE} [data-pdf-field="${name}"]`;

/** A drag across page one between points given as fractions of its box. */
async function drag(page: Page, first: Locator, from: [number, number], to: [number, number]) {
  const box = (await first.boundingBox())!;
  const point = ([x, y]: [number, number]) =>
    [box.x + box.width * x, box.y + box.height * y] as const;
  await page.mouse.move(...point(from));
  await page.mouse.down();
  await page.mouse.move(...point(to), { steps: 6 });
  await page.mouse.up();
}

test('PDF, flattened downloads a copy with no marks or fields left, the document unchanged', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Application form.pdf', fillablePdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);

  // A value filled and a rectangle drawn.
  const name = page.locator(field('name'));
  await name.click();
  await name.fill('Ada Lovelace');
  await name.press('Enter');
  await (await officeMenuItem(page, ['Insert', 'Shape', 'Rectangle'])).click();
  await drag(page, first, [0.75, 0.1], [0.92, 0.18]);
  const rectangles = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="rectangle"]`);
  await expect(rectangles).toHaveCount(1);

  const item = await officeMenuItem(page, ['File', 'Download', 'PDF, flattened']);
  await page.screenshot({ path: test.info().outputPath('pdf-flatten-menu.png') });
  const [download] = await Promise.all([page.waitForEvent('download'), item.click()]);
  expect(download.suggestedFilename()).toBe('Application form.pdf');
  const flattened = Uint8Array.from(readFileSync(await download.path()));

  // The copy: nothing left as a mark or a field, the value written into the page.
  expect(await fileAnnotationsOf(flattened)).toEqual([]);
  expect(await fieldNamesOf(flattened)).toEqual([]);
  expect((await pageTextsOf(flattened))[0]).toContain('Ada Lovelace');

  // The document: its field still filled and its rectangle still a mark; Download > PDF still writes both.
  await expect(name).toHaveValue('Ada Lovelace');
  await expect(rectangles).toHaveCount(1);
  const baked = Uint8Array.from(await downloadedPdf(page));
  expect((await fileAnnotationsOf(baked)).map((annotation) => annotation.kind)).toEqual(['Square']);
  expect(await fieldNamesOf(baked)).toContain('name');

  // The copy opened as a document of its own: the value and the rectangle drawn, no field to fill.
  await page.goto('/explorer/all');
  await dropPdf(page, 'Flattened.pdf', flattened);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await page.waitForTimeout(1_500);
  await expect(page.locator(`${PAGE_ONE} [data-pdf-field]`)).toHaveCount(0);
  await expect(page.locator(`${PAGE_ONE} [data-pdf-mark-kind]`)).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('pdf-flattened-opened.png') });
  expectNoPageErrors(pageErrors);
});

// Tools > Flatten (document-tools.md "Flattening"): asked first, then the stored file replaced for everyone; a
// flattened mark's thread stays, "On flattened content", and a flattened field is filled no more.
test('Tools > Flatten writes marks into the stored file, keeping their threads on flattened content', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Lease.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);

  // A highlight with a comment.
  await dragAcrossFirstLine(page, first, { from: 2, to: 120 });
  await page.keyboard.press('Control+Alt+M');
  const draft = page.getByRole('group', { name: 'New comment' });
  await draft.getByRole('textbox', { name: 'Add a comment' }).fill('Is this the latest figure?');
  await draft.getByRole('button', { name: 'Comment', exact: true }).click();
  const highlights = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="highlight"]`);
  await expect(highlights).toHaveCount(1);

  // Asked first, in Editing: the pages, only what prints, and what follows.
  await chooseEditing(page);
  await (await officeMenuItem(page, ['Tools', 'Flatten', 'Marks'])).click();
  const dialog = page.getByRole('dialog', { name: 'Flatten marks' });
  await expect(dialog.getByRole('radio', { name: 'All' })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: 'Only what prints' })).not.toBeChecked();
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('pdf-flatten-dialog.png') });
  await dialog.getByRole('button', { name: 'Flatten' }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });

  // The highlight is the page's own now: no mark, its thread kept on flattened content, here and after a reload.
  await expect(highlights).toHaveCount(0, { timeout: 30_000 });
  for (const reloaded of [false, true]) {
    if (reloaded) {
      await page.reload();
      await pageOneDrawn(page);
    }
    // The panel stays open across a reload; the keys open it where it is not.
    const panel = page.getByRole('complementary', { name: 'Comments' });
    if (!(await panel.isVisible())) {
      await page.locator('[data-pdf-pages]').first().focus();
      await page.keyboard.press('Control+Alt+Shift+KeyA');
    }
    await expect(panel).toContainText('On flattened content');
    await expect(panel).toContainText('Is this the latest figure?');
  }
  await page.waitForTimeout(1_500);
  await page.screenshot({ path: test.info().outputPath('pdf-flattened-thread.png') });
  expect(await fileAnnotationsOf(Uint8Array.from(await downloadedPdf(page)))).toEqual([]);
  expectNoPageErrors(pageErrors);
});

test('Tools > Flatten writes the fields of the page chosen, leaving nothing to fill', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Application form.pdf', fillablePdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  const name = page.locator(field('name'));
  await name.click();
  await name.fill('Ada Lovelace');
  await name.press('Enter');

  await chooseEditing(page);
  await (await officeMenuItem(page, ['Tools', 'Flatten', 'Fields'])).click();
  const dialog = page.getByRole('dialog', { name: 'Flatten fields' });
  await dialog.getByRole('radio', { name: 'Current page' }).check();
  await dialog.getByRole('button', { name: 'Flatten' }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });

  await expect(page.locator(`${PAGE_ONE} [data-pdf-field]`)).toHaveCount(0, { timeout: 30_000 });
  const stored = Uint8Array.from(await downloadedPdf(page));
  expect(await fieldNamesOf(stored)).toEqual([]);
  expect((await pageTextsOf(stored))[0]).toContain('Ada Lovelace');
  await page.waitForTimeout(1_500);
  await page.screenshot({ path: test.info().outputPath('pdf-flattened-fields.png') });
  expectNoPageErrors(pageErrors);
});

// live-editing-and-storage.md "Flattening here replaces the stored file": in This Browser the flattened file is kept
// here and named by the record, the old one forgotten; every browser tab on the PDF opens the new file; no version
// history is promised.
test('Tools > Flatten in This Browser replaces the file kept here, for every browser tab on it', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  const stored = await textPdf(2);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Notes.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  const id = new URL(page.url()).pathname.split('/')[2]!;

  // A highlight with a comment, then the PDF taken offline.
  await dragAcrossFirstLine(page, first, { from: 2, to: 120 });
  await page.keyboard.press('Control+Alt+M');
  const draft = page.getByRole('group', { name: 'New comment' });
  await draft.getByRole('textbox', { name: 'Add a comment' }).fill('Kept in this browser?');
  await draft.getByRole('button', { name: 'Comment', exact: true }).click();
  const highlights = (on: Page) => on.locator(`${PAGE_ONE} [data-pdf-mark-kind="highlight"]`);
  await expect(highlights(page)).toHaveCount(1);
  await expect(page.locator('[data-save-status]').first()).toHaveAttribute(
    'data-save-status',
    'saved',
  );
  await page.goto('/explorer/all');
  await rowMenu(page, 'Notes', 'Take Offline');
  await page.getByRole('button', { name: 'Take Offline', exact: true }).click();
  await expect.poll(() => savedStates(page, id), { timeout: 30_000 }).toBe(1);

  // Open here and in a second browser tab.
  await page.goto(`/document/${id}`);
  await pageOneDrawn(page);
  await expect(page.locator('[data-save-status]').first()).toHaveAttribute(
    'data-save-status',
    'this-browser',
  );
  const other = await page.context().newPage();
  await other.setViewportSize({ width: 1280, height: 860 });
  await other.goto(`/document/${id}`);
  await pageOneDrawn(other);
  await expect(highlights(other)).toHaveCount(1);

  // Asked first, promising no version history here.
  await chooseEditing(page);
  await (await officeMenuItem(page, ['Tools', 'Flatten', 'Marks'])).click();
  const dialog = page.getByRole('dialog', { name: 'Flatten marks' });
  await expect(dialog).toContainText("They become part of the pages and can't be changed after.");
  await expect(dialog).not.toContainText('Version history');
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('pdf-flatten-this-browser-dialog.png') });
  await dialog.getByRole('button', { name: 'Flatten' }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });

  // The highlight is the page's own in both browser tabs; the file kept here is the new one alone.
  await expect(highlights(page)).toHaveCount(0, { timeout: 30_000 });
  await expect(highlights(other)).toHaveCount(0, { timeout: 30_000 });
  await expect
    .poll(() => keptFiles(page), { timeout: 30_000 })
    .toEqual([expect.not.stringMatching(sha256(stored))]);
  const flattened = Uint8Array.from(await downloadedPdf(page));
  expect(await fileAnnotationsOf(flattened)).toEqual([]);
  expect(await keptFiles(page)).toEqual([sha256(flattened)]);

  // After a reload: no mark, the thread kept on flattened content, still in This Browser.
  await page.reload();
  await pageOneDrawn(page);
  await expect(highlights(page)).toHaveCount(0);
  const panel = page.getByRole('complementary', { name: 'Comments' });
  if (!(await panel.isVisible())) {
    await page.locator('[data-pdf-pages]').first().focus();
    await page.keyboard.press('Control+Alt+Shift+KeyA');
  }
  await expect(panel).toContainText('On flattened content');
  await expect(panel).toContainText('Kept in this browser?');
  await page.waitForTimeout(1_500);
  await page.screenshot({ path: test.info().outputPath('pdf-flattened-this-browser.png') });
  await other.close();
  expectNoPageErrors(pageErrors);
});

// document-tools.md "Flattening": PDF, flattened merges the layers as this person sees them; the document keeps them.
test('PDF, flattened merges the layers as shown for this person', async ({ page, pageErrors }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Layered.pdf', layeredDrawingPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  // Notes, hidden by the file, shown; Plan, shown by the file, hidden: for this person alone.
  await page
    .getByRole('toolbar', { name: 'Panels' })
    .getByRole('button', { name: 'Layers' })
    .click();
  const layers = page.getByRole('list', { name: 'Layers' });
  await layers.getByRole('button', { name: 'Notes' }).click();
  await layers.getByRole('button', { name: 'Plan' }).click();
  await expect(layers.getByRole('button', { name: 'Plan' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );

  const item = await officeMenuItem(page, ['File', 'Download', 'PDF, flattened']);
  const [download] = await Promise.all([page.waitForEvent('download'), item.click()]);
  const flattened = Uint8Array.from(readFileSync(await download.path()));
  // Notes' red square is the page's own now; Plan's black one went with its layer, and no layer is left.
  const [contents] = await pageContentsOf(flattened);
  expect(contents).toMatch(/300 300 100 100 re/);
  expect(contents).not.toMatch(/72 72 100 100 re/);
  expect(await layerNamesOf(flattened)).toEqual([]);

  // The document keeps its layers: Download > PDF is the file as it was.
  expect(sha256(Uint8Array.from(await downloadedPdf(page)))).toBe(sha256(layeredDrawingPdf()));
  expectNoPageErrors(pageErrors);
});
