import { textPdf } from '@livedoc/pdf-documents/testing';
import type { Locator, Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { certificate, PASSWORD } from './pdf-document-certificates';
import { chooseEditing, dropPdf, pageOneDrawn, withEditing } from './pdf-document-pages';

// Signed an earlier version (docs/specs/035-pdf-documents/signing.md "Changes after a signature"; version-history.md
// "The signed versions on the signatures panel"): a PDF signed in LiveDoc, then rewritten by Flatten, lists the
// signature it lost under "Signed an earlier version", and View signed version opens version history on it.

test.use({ timezoneId: 'Europe/London' });

/** A rectangle drawn on page one between points given as fractions of its box. */
async function rectangle(page: Page, first: Locator) {
  await (await officeMenuItem(page, ['Insert', 'Shape', 'Rectangle'])).click();
  const box = (await first.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.1);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.2, { steps: 6 });
  await page.mouse.up();
}

test('a signed version a rewrite left behind is listed, and opens in version history', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Lease.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);

  await (await officeMenuItem(page, ['Insert', 'Signature', 'Certificate signature'])).click();
  const signing = page.getByRole('dialog', { name: 'Sign with a certificate' });
  await signing.getByLabel('Certificate file').setInputFiles(certificate('signer'));
  await signing.getByLabel('Password').fill(PASSWORD);
  await signing.getByRole('button', { name: 'Continue' }).click();
  await signing.getByRole('checkbox', { name: 'Show it on a page' }).uncheck();
  await signing.getByRole('button', { name: 'Sign', exact: true }).click();
  await expect(signing).toBeHidden({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Signed: open Signatures' })).toBeVisible({
    timeout: 30_000,
  });

  // A mark, then Flatten in Editing: a rewrite, which the signature does not survive.
  await rectangle(page, first);
  await chooseEditing(page);
  await (await officeMenuItem(page, ['Tools', 'Flatten', 'Marks'])).click();
  await page
    .getByRole('dialog', { name: 'Edit a signed PDF?' })
    .getByRole('button', { name: 'Edit anyway' })
    .click();
  const flatten = page.getByRole('dialog', { name: 'Flatten marks' });
  await flatten.getByRole('button', { name: 'Flatten' }).click();
  await expect(flatten).toBeHidden({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Signed: open Signatures' })).toHaveCount(0, {
    timeout: 30_000,
  });

  await (await officeMenuItem(page, ['View', 'Signatures'])).click();
  const earlier = page.getByRole('region', { name: 'Signed an earlier version' });
  await expect(earlier).toBeVisible({ timeout: 30_000 });
  await expect(earlier.getByRole('listitem')).toHaveCount(1);
  // The date is written in the reader's own way.
  await expect(earlier).toHaveText(
    /^Signed an earlier versionSigned by .+, .+\d{4}View signed version$/,
  );
  await page.screenshot({ path: test.info().outputPath('pdf-earlier-signed.png') });

  await earlier.getByRole('button', { name: 'View signed version' }).click();
  const history = page.getByRole('dialog', { name: 'Version history' });
  await expect(history).toBeVisible();
  await expect(history.getByRole('option', { selected: true })).toContainText(/Signed by /);
  await expect(history.locator('[data-pdf-surface="ready"]')).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press('Escape');
  await expect(history).toBeHidden();
  expectNoPageErrors(pageErrors);
});
