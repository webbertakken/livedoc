// The test certificates and the certificate dialog's first step, for the signing specs
// (docs/specs/035-pdf-documents/signing.md "Certificate signatures"). The certificates are made by
// packages/pdf-documents/scripts/make-test-certificates.sh: trusted by nothing.
import { fileURLToPath } from 'node:url';
import type { Locator } from '@playwright/test';
import { expect } from '../fixtures';

/** A test certificate file's path, by its name. */
export const certificate = (name: string) =>
  fileURLToPath(
    new URL(
      `../../../../packages/pdf-documents/src/testing/certificates/${name}.p12`,
      import.meta.url,
    ),
  );
export const PASSWORD = 'livedoc';
export const NOT_CHECKED = 'LiveDoc hasn’t checked who issued this certificate.';

/** The certificate step: a test certificate chosen, its password given, and Continue. */
export async function readCertificate(
  dialog: Locator,
  name: string,
  password: string,
): Promise<void> {
  await dialog.getByLabel('Certificate file').setInputFiles(certificate(name));
  await expect(dialog.getByText(`${name}.p12`)).toBeVisible();
  await dialog.getByLabel('Password').fill(password);
  await dialog.getByRole('button', { name: 'Continue' }).click();
}
