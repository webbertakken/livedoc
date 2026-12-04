import { readFileSync } from 'node:fs';
import {
  fieldNamesOf,
  fileAnnotationsOf,
  fillablePdf,
  pageTextsOf,
  textPdf,
} from '@livedoc/pdf-documents/testing';
import type { Locator, Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  dragAcrossFirstLine,
  downloadedPdf,
  dropPdf,
  PAGE_ONE,
  pageOneDrawn,
} from './pdf-document-pages';

// Download > PDF, flattened (docs/specs/035-pdf-documents/document-tools.md "Flattening"; files-print-and-sync.md
// "Downloading"): a copy of the bake with marks and fields written into the page content, every page, without asking;
// the document itself is unchanged.

/** editing-modes.md's test-only switch (pdf-modes.ts `PDF_EDITING_TEST_SWITCH`). */
const PDF_EDITING_TEST_SWITCH = 'livedoc:test:pdf-editing';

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

/**
 * Opens Editing, which holds Tools > Flatten, through the test-only switch (editing-modes.md): set before the page
 * loads, it makes Editing choosable on the mode switch.
 */
async function withEditing(page: Page): Promise<void> {
  await page.addInitScript((key) => sessionStorage.setItem(key, '1'), PDF_EDITING_TEST_SWITCH);
}

async function chooseEditing(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Mode: / }).click();
  await page.getByRole('menuitemradio', { name: /Editing/ }).click();
  await expect(page.getByRole('button', { name: 'Mode: Editing' })).toBeVisible();
}

// Tools > Flatten (document-tools.md "Flattening"): asked first, then the stored file replaced for everyone; a
// flattened mark's thread stays, "On flattened content", and a flattened field is filled no more.
test('Tools > Flatten writes marks into the stored file, keeping their threads on flattened content', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await withEditing(page);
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
  await withEditing(page);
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
