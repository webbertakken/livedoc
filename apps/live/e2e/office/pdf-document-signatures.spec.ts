import { signedPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { dropPdf, pageOneDrawn } from './pdf-document-pages';

// The signatures a file arrives with (docs/specs/035-pdf-documents/signing.md "The signatures panel";
// reading-surface.md "The title row", "Notices"): each checked in the browser, said intact or changed with whom the
// certificate names and what LiveDoc has not checked; the chip and the notice open the panel; Details downloads the
// certificate.

const NOT_CHECKED = 'LiveDoc hasn’t checked who issued this certificate.';

/** The signed fixture with one byte inside what its signature covers changed: the page's width, 612 to 613. */
function tampered(bytes: Uint8Array): Uint8Array {
  const copy = bytes.slice();
  const at = Buffer.from(copy).indexOf('612 792');
  copy[at + 2] = '3'.charCodeAt(0);
  return copy;
}

test('a signed PDF says it is signed, and its panel says what was checked and downloads the certificate', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Signed lease.pdf', await signedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  const chip = page.getByRole('button', { name: 'Signed: open Signatures' });
  await expect(chip).toBeVisible({ timeout: 15_000 });
  const notice = page
    .getByRole('status')
    .filter({ hasText: 'This PDF is signed. Reviewing keeps its signatures valid.' });
  await expect(notice).toBeVisible();
  await notice.getByRole('button', { name: 'Signatures' }).click();

  const row = page.getByRole('list', { name: 'Signatures' }).locator('li[data-pdf-signature]');
  await expect(row).toHaveAccessibleName(
    `Not changed since it was signed. Signed by Ada Lovelace, Analytical Engines. ${NOT_CHECKED}`,
  );
  await expect(row).toContainText('The whole file');
  await expect(row).toContainText('Reason: I approve');
  await expect(row).toContainText('Time from the signer’s computer');
  await row.getByRole('button', { name: 'Details' }).click();
  await expect(row).toContainText('Serial number 1234');
  await page.screenshot({ path: test.info().outputPath('pdf-signatures-panel.png') });

  const download = page.waitForEvent('download');
  await row.getByRole('button', { name: 'Download certificate' }).click();
  expect((await download).suggestedFilename()).toBe('Ada Lovelace.cer');
  expectNoPageErrors(pageErrors);
});

test('a PDF changed inside what its signature covers says so, and shows no signed notice', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Altered lease.pdf', tampered(await signedPdf()));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  const chip = page.getByRole('button', { name: 'Signature problem: open Signatures' });
  await expect(chip).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('This PDF is signed.', { exact: false })).toHaveCount(0);
  await chip.click();
  const row = page.getByRole('list', { name: 'Signatures' }).locator('li[data-pdf-signature]');
  await expect(row).toHaveAttribute('data-pdf-signature-check', 'changed');
  await expect(row).toContainText('The signed content was changed');
  await page.screenshot({ path: test.info().outputPath('pdf-signatures-changed.png') });
  expectNoPageErrors(pageErrors);
});
