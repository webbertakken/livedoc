import { signedPdf } from '@livedoc/pdf-documents/testing';
import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { dropPdf, pageOneDrawn } from './pdf-document-pages';

// Editing a signed PDF (docs/specs/035-pdf-documents/signing.md "Changes after a signature", fork F8): entering Editing
// says what a rewrite invalidates before anything is changed; Tools > Flatten asks first, Cancel changing nothing and
// asking again, Edit anyway going on to Flatten's dialog and asking no more for that stored file.

const INVALIDATES =
  'Editing will invalidate 1 signature. The signed version stays in version history.';

/** editing-modes.md's test-only switch (pdf-modes.ts `PDF_EDITING_TEST_SWITCH`), set before the page loads. */
const withEditing = (page: Page) =>
  page.addInitScript(() => sessionStorage.setItem('livedoc:test:pdf-editing', '1'));

test('Editing a signed PDF says what it invalidates, and Flatten asks first', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Signed lease.pdf', await signedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await expect(page.getByRole('button', { name: 'Signed: open Signatures' })).toBeVisible({
    timeout: 15_000,
  });

  await page.getByRole('button', { name: /^Mode: / }).click();
  await page.getByRole('menuitemradio', { name: /Editing/ }).click();
  await expect(page.getByRole('button', { name: 'Mode: Editing' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: INVALIDATES })).toBeVisible();

  await (await officeMenuItem(page, ['Tools', 'Flatten', 'Marks'])).click();
  const question = page.getByRole('dialog', { name: 'Edit a signed PDF?' });
  await expect(question).toContainText(INVALIDATES);
  await page.screenshot({ path: test.info().outputPath('pdf-edit-anyway.png') });
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'Flatten marks' })).toBeHidden();

  await (await officeMenuItem(page, ['Tools', 'Flatten', 'Marks'])).click();
  await question.getByRole('button', { name: 'Edit anyway' }).click();
  const flatten = page.getByRole('dialog', { name: 'Flatten marks' });
  await expect(flatten).toBeVisible();
  await flatten.getByRole('button', { name: 'Cancel' }).click();
  await (await officeMenuItem(page, ['Tools', 'Flatten', 'Marks'])).click();
  await expect(flatten).toBeVisible();
  await expect(question).toBeHidden();
  expectNoPageErrors(pageErrors);
});
