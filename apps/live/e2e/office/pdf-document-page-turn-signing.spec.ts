import { rotatedPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { certificate, PASSWORD } from './pdf-document-certificates';
import { downloadedPdf, dropPdf, pageOneDrawn } from './pdf-document-pages';

// A visible certificate signature on a page the file turns (docs/specs/035-pdf-documents/signing.md "The visible
// appearance": On a page the file turns): the fixture's first page says `/Rotate 90`; a press places the box as the page
// reads, wider than high on the screen, and its lines are laid out upright, the widget's `MK` `R` the page's turn.

test.use({ timezoneId: 'Europe/London' });

test('a visible signature on a page the file turns reads upright', async ({ page, pageErrors }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const stored = rotatedPdf();
  await dropPdf(page, 'Turned lease.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  const blank = await first.screenshot();

  await (await officeMenuItem(page, ['Insert', 'Signature', 'Certificate signature'])).click();
  const dialog = page.getByRole('dialog', { name: 'Sign with a certificate' });
  await dialog.getByLabel('Certificate file').setInputFiles(certificate('signer'));
  await dialog.getByLabel('Password').fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await dialog.getByLabel('Reason').fill('I approve');
  await dialog.getByRole('button', { name: 'Sign', exact: true }).click();

  // A press on the turned page places the box, and the dialog signs.
  const at = (await first.boundingBox())!;
  await page.mouse.click(at.x + at.width * 0.4, at.y + at.height * 0.4);
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Signed: open Signatures' })).toBeVisible({
    timeout: 30_000,
  });
  // Drawn again from the signed file: the page shows the signature.
  await expect
    .poll(async () => (await first.screenshot()).equals(blank), { timeout: 30_000 })
    .toBe(false);
  await first.screenshot({ path: test.info().outputPath('pdf-page-turn-signature.png') });

  // The signed file: its widget turned with the page, its appearance upright by its Matrix.
  const added = (await downloadedPdf(page)).subarray(stored.length).toString('latin1');
  expect(added).toMatch(/\/MK\s*<<\s*\/R 90\b/);
  expect(added).toContain('/Matrix [0 1 -1 0 ');
  expectNoPageErrors(pageErrors);
});
