import { readFileSync } from 'node:fs';
import {
  fieldNamesOf,
  fileAnnotationsOf,
  fillablePdf,
  pageTextsOf,
} from '@livedoc/pdf-documents/testing';
import type { Locator, Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { downloadedPdf, dropPdf, PAGE_ONE, pageOneDrawn } from './pdf-document-pages';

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
