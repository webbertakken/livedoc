import { claimingPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  chooseMode,
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  sha256,
} from './pdf-document-pages';

// A file that claims PDF/A and PDF/UA (docs/specs/035-pdf-documents/saving.md "Conformance claims"): the notice says what
// a change does where the mode can make one, Learn more says why; unchanged it downloads as it came, its claims in it,
// and changed it claims nothing.

test('a file that claims a conformance keeps it until it is changed, which is said first', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const stored = claimingPdf();
  await dropPdf(page, 'Lease agreement.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  const notice = page.getByRole('status').filter({
    hasText: 'This PDF claims PDF/A-2a and PDF/UA-1. Changing it removes the claims.',
  });
  await expect(notice).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: test.info().outputPath('pdf-conformance-notice.png') });
  await notice.getByRole('button', { name: 'Learn more' }).click();
  const dialog = page.getByRole('dialog', { name: 'Conformance claims' });
  await expect(dialog).toContainText('PDF/A is a standard for files kept in archives');
  // The dialog's entrance settled, for the picture.
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('pdf-conformance-learn-more.png') });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // Viewing changes nothing, so nothing is said there.
  await chooseMode(page, 'Viewing');
  await expect(notice).toBeHidden();
  expect(sha256(await downloadedPdf(page))).toBe(sha256(stored));

  await chooseEditing(page);
  await expect(notice).toBeVisible();
  await (await officeMenuItem(page, ['Pages', 'Rotate', 'Clockwise'])).click();
  await expect(page.locator('[data-pdf-pages-turned-said]')).toHaveText('Page 1 turned clockwise.');
  const written = (await downloadedPdf(page)).toString('latin1');
  expect(written).toContain('application/pdf');
  expect(written).not.toMatch(/pdfaid:part|<pdfuaid:part>/);
  expectNoPageErrors(pageErrors);
});
