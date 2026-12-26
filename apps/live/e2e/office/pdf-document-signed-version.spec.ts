import {
  signedThenMarkedPdf,
  signedThenRewordedPdf,
  twiceSignedPdf,
  visiblySignedPdf,
} from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { dropPdf, pageOneDrawn } from './pdf-document-pages';

// View signed version (docs/specs/035-pdf-documents/signing.md "The signatures panel"): a row whose covering can be
// said opens the file as it stood when it was signed, over the whole window and read only, its own signatures panel
// showing that state; Back to now, or Escape on the bar, returns focus to the row's button.

test('a signature signed before later changes opens its signed version, read only, and Back to now returns', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Twice signed lease.pdf', await twiceSignedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  await page.getByRole('button', { name: 'Signed, changed since: open Signatures' }).click();
  const rows = page.getByRole('list', { name: 'Signatures' }).locator('li[data-pdf-signature]');
  await expect(rows).toHaveCount(2);
  const first = rows.nth(0);
  await expect(first).toContainText('Changed since it was signed');
  await expect(first).toContainText('The signed version, before later changes, is intact');
  // What changed after it (signing.md: the changes listed under what a signature covers).
  await expect(first.getByRole('list', { name: 'Changes after this signature' })).toHaveText(
    '1 more signature',
  );
  await expect(rows.nth(1)).toContainText('The whole file');
  const view = first.getByRole('button', { name: 'View signed version' });
  await view.click();

  const version = page.getByRole('dialog', { name: 'Signed version' });
  await expect(version).toBeVisible();
  // The time is written in the browser's own way and zone.
  await expect(version).toContainText(
    /Signed by Ada Lovelace, Analytical Engines · .+ · Read only/,
  );
  const back = version.getByRole('button', { name: 'Back to now' });
  await expect(back).toBeFocused();
  await expect(version.locator('[data-pdf-surface="ready"]')).toBeVisible({ timeout: 30_000 });
  await expect(version.locator('[data-pdf-page="1"]')).toHaveAttribute(
    'data-pdf-page-drawn',
    'true',
    {
      timeout: 30_000,
    },
  );
  await expect(version.getByText('This PDF is signed.', { exact: false })).toHaveCount(0);
  // The version's own panel: one signature, which covers the whole of it.
  await version.getByRole('button', { name: 'Signed: open Signatures' }).click();
  const theirs = version
    .getByRole('list', { name: 'Signatures' })
    .locator('li[data-pdf-signature]');
  await expect(theirs).toHaveCount(1);
  await expect(theirs).toContainText('The whole file');
  await expect(theirs).toContainText('Reason: I approve');
  await expect(theirs.getByRole('button', { name: 'View signed version' })).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('pdf-signed-version.png') });

  await back.click();
  await expect(version).toHaveCount(0);
  await expect(view).toBeFocused();
  await view.click();
  await expect(page.getByRole('dialog', { name: 'Signed version' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Signed version' })).toHaveCount(0);
  await expect(view).toBeFocused();
  expectNoPageErrors(pageErrors);
});

test('a mark another reader added after a signature is listed under what it covers', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Marked lease.pdf', await signedThenMarkedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  await page.getByRole('button', { name: 'Signed, changed since: open Signatures' }).click();
  const row = page
    .getByRole('list', { name: 'Signatures' })
    .locator('li[data-pdf-signature]')
    .first();
  await expect(row.getByRole('list', { name: 'Changes after this signature' })).toHaveText(
    '1 mark added on page 1',
  );
  await page.screenshot({ path: test.info().outputPath('pdf-signature-later-changes.png') });
  expectNoPageErrors(pageErrors);
});

// signing.md "What came after a signature is said whole": a harmless mark never stands for the page's other words.
test('other words put on a page after a signature are named before the mark beside them', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Reworded lease.pdf', await signedThenRewordedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  await page.getByRole('button', { name: 'Signed, changed since: open Signatures' }).click();
  const row = page
    .getByRole('list', { name: 'Signatures' })
    .locator('li[data-pdf-signature]')
    .first();
  await expect(row).toContainText('Changed since it was signed');
  await expect(
    row.getByRole('list', { name: 'Changes after this signature' }).getByRole('listitem'),
  ).toHaveText(['What page 1 shows was changed', '1 mark added on page 1']);
  await page.screenshot({ path: test.info().outputPath('pdf-signature-reworded.png') });
  expectNoPageErrors(pageErrors);
});

test('a visible signature on the page is a button that opens its row, by keyboard and by a press', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Visibly signed lease.pdf', await visiblySignedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);

  // signing.md "The page button": named by its signer, time and state.
  const button = first.getByRole('button', {
    name: /^Signed by .+: Not changed since it was signed$/,
  });
  await expect(button).toBeVisible({ timeout: 15_000 });
  await button.focus();
  await page.keyboard.press('Enter');
  const row = page.getByRole('list', { name: 'Signatures' }).locator('li[data-pdf-signature="0"]');
  await expect(row).toBeFocused();
  await first.screenshot({ path: test.info().outputPath('pdf-signature-page-button.png') });
  await page.screenshot({ path: test.info().outputPath('pdf-signature-page-button-row.png') });

  await page.getByRole('button', { name: 'Close Signatures' }).click();
  await expect(row).toHaveCount(0);
  await button.click();
  await expect(row).toBeFocused();
  expectNoPageErrors(pageErrors);
});
