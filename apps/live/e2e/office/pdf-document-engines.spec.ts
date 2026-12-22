import type { Page } from '@playwright/test';
import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeDeviceMenuItem, officeFileChooser } from './office-menus';
import { dropPdf, PAGE_ONE, pageOneDrawn } from './pdf-document-pages';

// A PDF document's journey in every engine and on every device it works on (docs/specs/035-pdf-documents/
// pdf-document.md "Browsers and devices"): opened, its text found, highlighted, undone and redone, downloaded and
// opened again from the file, the highlight with it. Chromium runs it in `office` on every push; Firefox, Safari, a
// phone and a tablet in their own projects (E2E_ENGINES=1) before each quality gate.

const highlights = (page: Page) => page.locator(`${PAGE_ONE} [data-pdf-mark-kind="highlight"]`);

test('is opened, found in, highlighted, undone, downloaded and opened again', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Journey.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  // Its text found.
  await (await officeDeviceMenuItem(page, ['Edit', 'Find'])).click();
  const find = page.getByRole('search', { name: 'Find in this PDF' });
  await find.getByRole('searchbox').fill('the');
  await expect(find.getByRole('status')).toHaveText(/[1-9]/);
  await page.keyboard.press('Escape');

  // Page one's text selected and highlighted with the keyboard, undone and redone.
  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('ControlOrMeta+a');
  await expect(page.locator(`${PAGE_ONE} [data-pdf-text-selection]`)).toHaveCount(1);
  await page.keyboard.press('u');
  await expect(highlights(page)).toHaveCount(1);
  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(highlights(page)).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(highlights(page)).toHaveCount(1);
  const markId = await highlights(page).getAttribute('data-pdf-mark');

  // Downloaded, and that file opened again: the highlight is the file's own now.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    (await officeDeviceMenuItem(page, ['File', 'Download', 'PDF'])).click(),
  ]);
  const file = test.info().outputPath('Journey.pdf');
  await download.saveAs(file);
  const before = page.url();
  await (await officeFileChooser(page)).setFiles(file);
  await page.waitForURL((url) => url.href !== before, { timeout: 60_000 });
  // The engine draws the file's own marks into the page, under the id the download gave the highlight.
  const reopened = await pageOneDrawn(page);
  await expect(reopened).toHaveAttribute('data-pdf-file-marks', markId!);
  await expect(highlights(page)).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});
