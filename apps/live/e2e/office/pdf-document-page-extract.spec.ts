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

// Extracting pages (docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and replacing"): Pages >
// Extract… and the organise view's Extract open Extract pages; one PDF document made opens it, holding the page alone;
// one a page makes a document of each, beside this one, said politely, and Delete pages after extracting deletes
// them here.

const grid = (page: Page) => page.getByRole('grid', { name: 'Pages' });
const toolbar = (page: Page) => page.getByRole('toolbar', { name: 'Selected pages' });

/** Each page's number as its text says it ("Page 3"), in the downloaded file's order. */
async function downloadedPages(page: Page): Promise<string[]> {
  const texts = await pageTextsOf(new Uint8Array(await downloadedPdf(page)));
  return texts.map((text) => /Page (\d)/.exec(text)?.[1] ?? '-');
}

async function openFivePages(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Five pages.pdf', await textPdf(5));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
}

test('Extract makes one PDF document of the page in view and opens it', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await openFivePages(page);
  const source = page.url();

  await (await officeMenuItem(page, ['Pages', 'Extract…'])).click();
  const dialog = page.getByRole('dialog', { name: 'Extract page 1' });
  await expect(dialog.getByRole('radio', { name: 'One PDF document', exact: true })).toBeChecked();
  await page.screenshot({ path: test.info().outputPath('pdf-page-extract-dialog.png') });
  await dialog.getByRole('button', { name: 'Extract' }).click();

  await page.waitForURL((url) => url.href !== source && /\/document\//.test(url.pathname), {
    timeout: 30_000,
  });
  await pageOneDrawn(page);
  await expect(page.getByText('Five pages, page 1').first()).toBeVisible();
  expect(await downloadedPages(page)).toEqual(['1']);
  expectNoPageErrors(pageErrors);
});

test('the organise view extracts its selection one a page, beside it, and deletes the pages after', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await openFivePages(page);
  await chooseEditing(page);
  await (await officeMenuItem(page, ['Pages', 'Organise pages'])).click();
  await expect(grid(page)).toBeVisible();
  const field = toolbar(page).getByRole('textbox', { name: 'Select pages' });
  await field.fill('2-3');
  await field.press('Enter');
  await expect(toolbar(page).getByText('2 of 5 pages selected')).toBeVisible();

  await toolbar(page).getByRole('button', { name: 'Extract' }).click();
  const dialog = page.getByRole('dialog', { name: 'Extract 2 pages' });
  await dialog.getByRole('radio', { name: 'One PDF document a page' }).check();
  await dialog.getByRole('checkbox', { name: 'Delete pages after extracting' }).check();
  await page.screenshot({ path: test.info().outputPath('pdf-page-extract-each.png') });
  await dialog.getByRole('button', { name: 'Extract' }).click();

  await expect(page.locator('[data-pdf-pages-extracted-said]')).toHaveText(
    '2 PDF documents made, beside this one.',
    { timeout: 30_000 },
  );
  await expect.poll(() => downloadedPages(page)).toEqual(['1', '4', '5']);

  await page.goto('/explorer/all');
  await expect(page.getByText('Five pages, page 2').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Five pages, page 3').first()).toBeVisible();
  expectNoPageErrors(pageErrors);
});
