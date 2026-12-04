import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fileAnnotationsOf, textPdf } from '@livedoc/pdf-documents/testing';
import type { Locator, Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { downloadedPdf, dropPdf, pageOneDrawn } from './pdf-document-pages';

// Signing with a certificate (docs/specs/035-pdf-documents/signing.md "Certificate signatures", "Errors"): the
// dialog reads a .p12 in the page and says a wrong password or an expired certificate in words; signed, the bake
// with its live changes becomes the stored file, the panel lists the signature intact, and the file downloaded
// passes poppler's check of its signature and qpdf's of its structure.

// The test certificates (packages/pdf-documents/scripts/make-test-certificates.sh): trusted by nothing.
const certificate = (name: string) =>
  fileURLToPath(
    new URL(
      `../../../../packages/pdf-documents/src/testing/certificates/${name}.p12`,
      import.meta.url,
    ),
  );
const PASSWORD = 'livedoc';
const NOT_CHECKED = 'LiveDoc hasn’t checked who issued this certificate.';

// The certificates' dates are midnight UTC: read in London, as the dialog says them there.
test.use({ timezoneId: 'Europe/London' });

/** A drag across page one between points given as fractions of its box. */
async function drag(page: Page, first: Locator, from: [number, number], to: [number, number]) {
  const box = (await first.boundingBox())!;
  const point = ([x, y]: [number, number]) =>
    [box.x + box.width * x, box.y + box.height * y] as const;
  await page.mouse.move(...point(from));
  await page.mouse.down();
  await page.mouse.move(...point(to), { steps: 6 });
  await page.mouse.up();
}

async function readCertificate(dialog: Locator, name: string, password: string): Promise<void> {
  await dialog.getByLabel('Certificate file').setInputFiles(certificate(name));
  await expect(dialog.getByText(`${name}.p12`)).toBeVisible();
  await dialog.getByLabel('Password').fill(password);
  await dialog.getByRole('button', { name: 'Continue' }).click();
}

test('signing with a certificate makes the signed bake the stored file, intact and valid', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Lease.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);

  // A live change, which the signature covers once the bake writes it in.
  await (await officeMenuItem(page, ['Insert', 'Shape', 'Rectangle'])).click();
  await drag(page, first, [0.6, 0.1], [0.85, 0.2]);
  await expect(page.locator('[data-pdf-page="1"] [data-pdf-mark-kind="rectangle"]')).toHaveCount(1);

  await (await officeMenuItem(page, ['Insert', 'Signature', 'Certificate signature'])).click();
  const dialog = page.getByRole('dialog', { name: 'Sign with a certificate' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Continue' })).toBeDisabled();

  // A wrong password, then an expired certificate: each said, the password emptied.
  await readCertificate(dialog, 'signer', 'not the password');
  await expect(dialog.getByRole('alert')).toHaveText(
    "That password didn't open this certificate file.",
  );
  await expect(dialog.getByLabel('Password')).toHaveValue('');
  await readCertificate(dialog, 'expired', PASSWORD);
  await expect(dialog.getByRole('alert')).toHaveText(
    'This certificate expired on 31 December 2020.',
  );

  await dialog.getByLabel('Certificate file').setInputFiles(certificate('signer'));
  await dialog.getByLabel('Password').fill(PASSWORD);
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('pdf-certificate-signing-file.png') });
  await dialog.getByRole('button', { name: 'Continue' }).click();

  await expect(
    dialog.getByText('Ada Lovelace, issued by Analytical Engines CA, expires 1 January 2076'),
  ).toBeVisible();
  await expect(
    dialog.getByText(/^Time from this computer: \d{1,2} \w+ \d{4}, \d\d:\d\d$/),
  ).toBeVisible();
  await dialog.getByLabel('Reason').fill('I approve');
  await dialog.getByLabel('Place').fill('London');
  await page.screenshot({ path: test.info().outputPath('pdf-certificate-signing-details.png') });
  await dialog.getByRole('button', { name: 'Sign', exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });

  // The stored file is the signed one: the panel lists its signature, intact, with what was given.
  const chip = page.getByRole('button', { name: 'Signed: open Signatures' });
  await expect(chip).toBeVisible({ timeout: 30_000 });
  await chip.click();
  const row = page.getByRole('list', { name: 'Signatures' }).getByRole('listitem');
  await expect(row).toHaveAccessibleName(
    `Not changed since it was signed. Signed by Ada Lovelace, Analytical Engines. ${NOT_CHECKED}`,
  );
  await expect(row).toContainText('The whole file');
  await expect(row).toContainText('Reason: I approve');
  await expect(row).toContainText('Time from the signer’s computer');
  // The rectangle is the signed file's own now, written in by the bake.
  await expect(
    page
      .getByRole('region', { name: 'Page 1 of 2' })
      .getByRole('button', { name: /^Rectangle by / }),
  ).toHaveCount(1);
  await page.screenshot({ path: test.info().outputPath('pdf-certificate-signing-panel.png') });

  // The file downloaded: its signature valid to poppler, its structure sound to qpdf, the rectangle written in.
  const signed = Uint8Array.from(await downloadedPdf(page));
  expect((await fileAnnotationsOf(signed)).map((annotation) => annotation.kind)).toContain(
    'Square',
  );
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-certificate-signed-')), 'signed.pdf');
  writeFileSync(file, signed);
  expect(execFileSync('pdfsig', ['-nocert', file], { encoding: 'utf8' })).toContain(
    'Signature is Valid',
  );
  execFileSync('qpdf', ['--check', file], { stdio: 'pipe' });
  expectNoPageErrors(pageErrors);
});
