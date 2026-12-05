import type { Page } from '@playwright/test';
import { signaturesPdf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { PASSWORD, readCertificate } from './pdf-document-certificates';
import { dropPdf, PAGE_ONE, pageOneDrawn } from './pdf-document-pages';

// A certified file's certification honoured (docs/specs/035-pdf-documents/signing.md "Certified files"): the fixture's
// first signature certifies it for filling in and signing, so a mark is refused with the reason and nothing is drawn.
// Certify: an Editor signing a file with no signature chooses what it allows, and the signed file honours it at once.

const REASON = 'The person who certified this PDF doesn’t allow marks.';

/** A drag across page one from a third to two thirds of its box. */
async function dragAcross(page: Page) {
  const box = (await page.locator(PAGE_ONE).first().boundingBox())!;
  await page.mouse.move(box.x + box.width / 3, box.y + box.height / 3);
  await page.mouse.down();
  await page.mouse.move(box.x + (box.width * 2) / 3, box.y + (box.height * 2) / 3, { steps: 6 });
  await page.mouse.up();
}

test('a mark on a file certified for filling in is refused with the reason', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Certified form.pdf', signaturesPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  // The certification holds once the signatures are read: the chip says they are.
  await expect(page.getByRole('button', { name: /: open Signatures$/ })).toBeVisible({
    timeout: 15_000,
  });

  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('Shift+D');
  await expect(page.locator('[data-pdf-tool]')).toHaveAttribute('data-pdf-tool', 'line');
  await dragAcross(page);
  await expect(page.getByText(REASON)).toBeVisible();
  await expect(page.locator(`${PAGE_ONE} [data-pdf-mark-kind]`)).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('pdf-certified-refused.png') });
  expectNoPageErrors(pageErrors);
});

test('an Editor certifies a PDF as they sign it, and a mark on it is then refused', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Policy.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  await (await officeMenuItem(page, ['Insert', 'Signature', 'Certificate signature'])).click();
  const dialog = page.getByRole('dialog', { name: 'Sign with a certificate' });
  await readCertificate(dialog, 'signer', PASSWORD);
  const certify = dialog.getByRole('combobox', { name: 'Certify' });
  await expect(certify).toHaveValue('none');
  await certify.selectOption({ label: 'Filling in and signing allowed' });
  await dialog.getByRole('checkbox', { name: 'Show it on a page' }).uncheck();
  await page.screenshot({ path: test.info().outputPath('pdf-certify-dialog.png') });
  await dialog.getByRole('button', { name: 'Sign', exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });

  await expect(page.getByRole('button', { name: /: open Signatures$/ })).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('Shift+D');
  await dragAcross(page);
  await expect(page.getByText(REASON)).toBeVisible();
  await expect(page.locator(`${PAGE_ONE} [data-pdf-mark-kind]`)).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});
