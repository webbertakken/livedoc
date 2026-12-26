import {
  testTimeStampAuthority,
  TEST_TIME_STAMP_AUTHORITY,
  textPdf,
} from '@livedoc/pdf-documents/testing';
import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { PASSWORD, readCertificate } from './pdf-document-certificates';
import { dropPdf, pageOneDrawn } from './pdf-document-pages';

// A time stamp (docs/specs/035-pdf-documents/signing.md "The time stamp authority", "A time stamp",
// "The signatures panel"): where the host names an authority, the dialog offers its time stamp, ticked; the authority
// not answering is said, and Sign without it signs with this computer's time; answering, the signature carries its
// time stamp and the panel reads its time as the authority's. The host's capabilities and its relay are answered here,
// by the test authority, as the api would hand its reply on (the relay itself is the api's own tests').

const NO_ANSWER = "The time stamp service didn't answer. Sign with this computer's time instead?";

// The certificates' dates are midnight UTC: read in London, as the dialog says them there.
test.use({ timezoneId: 'Europe/London' });

/** The host names the test authority, and its relay answers as `answering` says: the authority's reply, or none. */
async function hostWithAuthority(page: Page, answering: { now: boolean }): Promise<void> {
  const authority = await testTimeStampAuthority();
  await page.route('**/capabilities', async (route) => {
    const res = await route.fetch();
    const caps = (await res.json()) as Record<string, unknown>;
    await route.fulfill({
      response: res,
      json: { ...caps, pdfTimeStampAuthority: TEST_TIME_STAMP_AUTHORITY },
    });
  });
  await page.route('**/pdf/time-stamp', async (route) => {
    if (!answering.now) return route.fulfill({ status: 502, json: { error: 'no_answer' } });
    const query = route.request().postDataBuffer();
    return route.fulfill({
      status: 200,
      contentType: 'application/timestamp-reply',
      body: Buffer.from(await authority.answer(new Uint8Array(query ?? []))),
    });
  });
}

test('signing with a time stamp from the host’s authority', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 1000 });
  const answering = { now: false };
  await hostWithAuthority(page, answering);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Minutes.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  await (await officeMenuItem(page, ['Insert', 'Signature', 'Certificate signature'])).click();
  const dialog = page.getByRole('dialog', { name: 'Sign with a certificate' });
  await readCertificate(dialog, 'signer', PASSWORD);
  const tick = dialog.getByRole('checkbox', {
    name: `Add a time stamp from ${TEST_TIME_STAMP_AUTHORITY}`,
  });
  await expect(tick).toBeChecked();
  await expect(
    dialog.getByText(`Time from ${TEST_TIME_STAMP_AUTHORITY}’s time stamp, added as you sign`),
  ).toBeVisible();
  await dialog.getByRole('checkbox', { name: 'Show it on a page' }).uncheck();
  await page.screenshot({ path: test.info().outputPath('pdf-certificate-time-stamp-details.png') });

  // The authority does not answer: said, nothing signed, and the choice is the signer's.
  await dialog.getByRole('button', { name: 'Sign', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText(NO_ANSWER);
  const without = dialog.getByRole('button', { name: 'Sign without it' });
  await expect(without).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('pdf-certificate-time-stamp-no-answer.png'),
  });

  // Answering now: Sign asks it again, and the signature carries its time stamp.
  answering.now = true;
  await dialog.getByRole('button', { name: 'Sign', exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  const chip = page.getByRole('button', { name: 'Signed: open Signatures' });
  await expect(chip).toBeVisible({ timeout: 30_000 });
  await chip.click();
  const row = page.getByRole('list', { name: 'Signatures' }).locator('li[data-pdf-signature]');
  await expect(row).toContainText(
    `Time stamp that says it is by ${TEST_TIME_STAMP_AUTHORITY}, which LiveDoc hasn’t checked`,
  );
  await expect(row).toContainText('Not changed since it was signed');
  await page.screenshot({ path: test.info().outputPath('pdf-certificate-time-stamp-panel.png') });
  expectNoPageErrors(pageErrors);
});

test('Sign without it signs with this computer’s time where the authority does not answer', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 1000 });
  await hostWithAuthority(page, { now: false });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Minutes.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  await (await officeMenuItem(page, ['Insert', 'Signature', 'Certificate signature'])).click();
  const dialog = page.getByRole('dialog', { name: 'Sign with a certificate' });
  await readCertificate(dialog, 'signer', PASSWORD);
  await dialog.getByRole('checkbox', { name: 'Show it on a page' }).uncheck();
  await dialog.getByRole('button', { name: 'Sign', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText(NO_ANSWER);
  await dialog.getByRole('button', { name: 'Sign without it' }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Signed: open Signatures' }).click();
  await expect(
    page.getByRole('list', { name: 'Signatures' }).locator('li[data-pdf-signature]'),
  ).toContainText('Time from the signer’s computer');
  expectNoPageErrors(pageErrors);
});

// signing.md "A time stamp alone": Insert > Signature > Time stamp time-stamps the file with no signer; the panel lists
// it by its authority, intact, its time the authority's.
test('a time stamp alone replaces the stored file, listed by its authority', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 1000 });
  await hostWithAuthority(page, { now: true });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Minutes.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  await (await officeMenuItem(page, ['Insert', 'Signature', 'Time stamp'])).click();
  const dialog = page.getByRole('dialog', { name: 'Add a time stamp' });
  await expect(
    dialog.getByText(
      `A time stamp from ${TEST_TIME_STAMP_AUTHORITY} proves this PDF existed as it is now. It replaces the stored file, as signing does.`,
    ),
  ).toBeVisible();
  await expect(dialog.getByRole('list', { name: 'What it covers' })).toContainText(
    'The 1 page, as it shows now.',
  );
  await page.screenshot({ path: test.info().outputPath('pdf-time-stamp-alone-dialog.png') });
  await dialog.getByRole('button', { name: 'Add time stamp' }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });

  await page.getByRole('button', { name: 'Signed: open Signatures' }).click();
  const row = page.getByRole('list', { name: 'Signatures' }).locator('li[data-pdf-signature]');
  await expect(row).toContainText(`Time stamp that says it is by ${TEST_TIME_STAMP_AUTHORITY}`);
  await expect(row).toContainText(
    `Time stamp that says it is by ${TEST_TIME_STAMP_AUTHORITY}, which LiveDoc hasn’t checked`,
  );
  await expect(row).toContainText('Not changed since it was signed');
  await page.screenshot({ path: test.info().outputPath('pdf-time-stamp-alone-panel.png') });
  expectNoPageErrors(pageErrors);
});
