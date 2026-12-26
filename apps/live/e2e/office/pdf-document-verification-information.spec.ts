import { testPki, TEST_PKI_TIME_STAMPS, textPdf } from '@livedoc/pdf-documents/testing';
import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { PASSWORD, readCertificate } from './pdf-document-certificates';
import { dropPdf, pageOneDrawn } from './pdf-document-pages';

// Verification information (docs/specs/035-pdf-documents/signing.md "Verification information when signing", "Its
// dialog"): with the time stamp ticked, Add verification information (unticked) asks the revocation relay for each
// certificate that names an address, here the test PKI's time stamp authority's; answered, the dialog closes signed
// (B-LT); unanswered, it stays to say no verification information was added, with Done. A time stamp alone takes it
// alike. The host's capabilities and both relays are answered here, as the api would hand the replies on.

const SIGNED_NONE =
  'Signed with a time stamp. The issuer gave no revocation data, so no verification information was added.';
const STAMPED_NONE =
  'Time stamp added. Its issuer gave no revocation data, so no verification information was added.';

test.use({ timezoneId: 'Europe/London' });

/** The host names the PKI's authority; the revocation relay answers OCSP where `answering.now`, else 502. */
async function hostWithPki(page: Page, answering: { now: boolean }) {
  const pki = await testPki();
  const asked: string[] = [];
  await page.route('**/capabilities', async (route) => {
    const res = await route.fetch();
    const caps = (await res.json()) as Record<string, unknown>;
    await route.fulfill({
      response: res,
      json: { ...caps, pdfTimeStampAuthority: TEST_PKI_TIME_STAMPS },
    });
  });
  await page.route('**/pdf/time-stamp', async (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/timestamp-reply',
      body: Buffer.from(
        await pki.authority.answer(new Uint8Array(route.request().postDataBuffer() ?? [])),
      ),
    }),
  );
  await page.route('**/pdf/revocation', async (route) => {
    const body = route.request().postDataJSON() as { kind: string; certificate: string };
    asked.push(body.kind);
    if (!answering.now || body.kind !== 'ocsp')
      return route.fulfill({ status: 502, json: { error: 'no_answer' } });
    const certificate = new Uint8Array(Buffer.from(body.certificate, 'base64'));
    return route.fulfill({
      status: 200,
      contentType: 'application/ocsp-response',
      body: Buffer.from(await pki.ocsp(certificate)),
    });
  });
  return asked;
}

async function openPdf(page: Page) {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Minutes.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
}

test('signing with verification information, and saying where none came', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  const answering = { now: false };
  const asked = await hostWithPki(page, answering);
  await openPdf(page);

  await (await officeMenuItem(page, ['Insert', 'Signature', 'Certificate signature'])).click();
  const dialog = page.getByRole('dialog', { name: 'Sign with a certificate' });
  await readCertificate(dialog, 'signer', PASSWORD);
  const verify = dialog.getByRole('checkbox', { name: 'Add verification information' });
  await expect(verify).not.toBeChecked();
  await dialog
    .getByRole('checkbox', { name: `Add a time stamp from ${TEST_PKI_TIME_STAMPS}` })
    .uncheck();
  await expect(verify).toBeHidden();
  await dialog
    .getByRole('checkbox', { name: `Add a time stamp from ${TEST_PKI_TIME_STAMPS}` })
    .check();
  await verify.check();
  await dialog.getByRole('checkbox', { name: 'Show it on a page' }).uncheck();
  await page.screenshot({ path: test.info().outputPath('pdf-verification-details.png') });

  // No issuer answers: signed at B-T, and the dialog says so.
  await dialog.getByRole('button', { name: 'Sign', exact: true }).click();
  await expect(dialog.getByRole('status')).toHaveText(SIGNED_NONE, { timeout: 30_000 });
  expect(asked).toEqual(['ocsp', 'crl']);
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('pdf-verification-none.png') });
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toBeHidden();

  // Answering now: signed again, its verification information added, the dialog closed.
  answering.now = true;
  asked.length = 0;
  await (await officeMenuItem(page, ['Insert', 'Signature', 'Certificate signature'])).click();
  await readCertificate(dialog, 'signer', PASSWORD);
  await expect(verify).not.toBeChecked();
  await verify.check();
  await dialog.getByRole('checkbox', { name: 'Show it on a page' }).uncheck();
  await dialog.getByRole('button', { name: 'Sign', exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  expect(asked).toEqual(['ocsp']);
  // signing.md "Several signatures": the first now covers the earlier state; the chip says so once read again.
  await page.getByRole('button', { name: 'Signed, changed since: open Signatures' }).click();
  const rows = page.getByRole('list', { name: 'Signatures' }).locator('li[data-pdf-signature]');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Changed since it was signed');
  await expect(rows.nth(0)).toContainText('1 more signature');
  // Its verification information alone came after the second: that changes nothing a person sees.
  await expect(rows.nth(1)).toContainText('Not changed since it was signed');
  await page.screenshot({ path: test.info().outputPath('pdf-verification-panel.png') });
  expectNoPageErrors(pageErrors);
});

test('a time stamp alone with verification information, and without any come', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  const answering = { now: false };
  const asked = await hostWithPki(page, answering);
  await openPdf(page);

  await (await officeMenuItem(page, ['Insert', 'Signature', 'Time stamp'])).click();
  const dialog = page.getByRole('dialog', { name: 'Add a time stamp' });
  const verify = dialog.getByRole('checkbox', { name: 'Add verification information' });
  await expect(verify).not.toBeChecked();
  await verify.check();
  await page.screenshot({ path: test.info().outputPath('pdf-time-stamp-verification-dialog.png') });
  await dialog.getByRole('button', { name: 'Add time stamp' }).click();
  await expect(dialog.getByRole('status')).toHaveText(STAMPED_NONE, { timeout: 30_000 });
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toBeHidden();

  answering.now = true;
  asked.length = 0;
  await (await officeMenuItem(page, ['Insert', 'Signature', 'Time stamp'])).click();
  await verify.check();
  await dialog.getByRole('button', { name: 'Add time stamp' }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  expect(asked).toEqual(['ocsp']);
  // signing.md "Several signatures": the first now covers the earlier state; the chip says so once read again.
  await page.getByRole('button', { name: 'Signed, changed since: open Signatures' }).click();
  await expect(
    page.getByRole('list', { name: 'Signatures' }).locator('li[data-pdf-signature]'),
  ).toHaveCount(2);
  expectNoPageErrors(pageErrors);
});

// signing.md "Verification information after signing", "Its button": a signed row offers Add verification information;
// where no issuer answers, its row says so and nothing is added; answered, the stored file is replaced and the row,
// read again, offers it no more.
test('a signature row adds its verification information', async ({ page, pageErrors }) => {
  test.setTimeout(150_000);
  const answering = { now: false };
  const asked = await hostWithPki(page, answering);
  await openPdf(page);

  await (await officeMenuItem(page, ['Insert', 'Signature', 'Certificate signature'])).click();
  const dialog = page.getByRole('dialog', { name: 'Sign with a certificate' });
  await readCertificate(dialog, 'signer', PASSWORD);
  await dialog.getByRole('checkbox', { name: 'Show it on a page' }).uncheck();
  await dialog.getByRole('button', { name: 'Sign', exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  expect(asked).toEqual([]);

  await page.getByRole('button', { name: 'Signed: open Signatures' }).click();
  const row = page.getByRole('list', { name: 'Signatures' }).locator('li[data-pdf-signature]');
  const add = row.getByRole('button', { name: 'Add verification information' });
  await expect(add).toBeVisible();
  await add.click();
  await expect(row.getByRole('alert')).toHaveText('The issuer gave no revocation data.', {
    timeout: 30_000,
  });
  await page.screenshot({ path: test.info().outputPath('pdf-verification-row-none.png') });

  answering.now = true;
  await add.click();
  await expect(add).toBeHidden({ timeout: 30_000 });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Not changed since it was signed');
  await expect(row.getByRole('alert')).toBeHidden();
  await page.screenshot({ path: test.info().outputPath('pdf-verification-row-added.png') });
  expectNoPageErrors(pageErrors);
});
