import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// Tools > Protect (docs/specs/035-pdf-documents/redaction-and-protection.md "Protection"): passwords and permissions
// set in the dialog, the file rewritten with AES-256 and made the stored file; its setter not asked the open password
// again, a reload asking it; Remove protection asking the permissions password first, then whether to, and the file
// plain again.

const OPEN = 'Open sesame 42!';
const OWNER = 'Keeper of keys 7?';

/** Whether the bytes name an encryption dictionary of AES-256. */
const encrypted = (bytes: Buffer) => {
  const text = bytes.toString('latin1');
  return text.includes('/Encrypt') && text.includes('/AESV3');
};

test('Tools > Protect sets passwords and permissions, and Remove protection takes them off', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Lease.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  // The dialog: an open password and a permissions password, printing and copying not allowed.
  await (await officeMenuItem(page, ['Tools', 'Protect', 'Set passwords and permissions'])).click();
  const dialog = page.getByRole('dialog', { name: 'Passwords and permissions' });
  const protect = dialog.getByRole('button', { name: 'Protect' });
  await expect(protect).toBeDisabled();
  await dialog.getByRole('checkbox', { name: 'Ask for a password to open' }).check();
  await dialog.getByLabel('Open password').fill(OPEN);
  await dialog.getByLabel('Confirm').first().fill(OPEN);
  await expect(dialog.locator('[data-pdf-strength]').first()).toHaveAttribute(
    'data-pdf-strength',
    'strong',
  );
  await dialog.getByRole('checkbox', { name: 'Limit printing, changes and copying' }).check();
  await dialog.getByLabel('Permissions password').fill(OWNER);
  await dialog.getByLabel('Confirm').nth(1).fill(OWNER);
  await dialog.getByLabel('Printing', { exact: true }).selectOption('none');
  await dialog.getByLabel('Copying text and pictures').selectOption('none');
  await expect(dialog).toContainText(
    "If you forget this password, the PDF can't be opened. LiveDoc can't recover it.",
  );
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('pdf-protect-dialog-dark.png') });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.screenshot({ path: test.info().outputPath('pdf-protect-dialog-light.png') });
  await page.emulateMedia({ colorScheme: 'dark' });
  await protect.click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });

  // The setter is not asked the open password again: the pages are drawn, the limits said.
  await expect(
    page.getByRole('status').filter({ hasText: 'This PDF limits what can be done with it.' }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-pdf-surface="locked"]')).toHaveCount(0);
  await pageOneDrawn(page);
  expect(encrypted(await downloadedPdf(page))).toBe(true);

  // A reload asks the open password, as it asks everyone.
  await page.reload();
  await expect(page.locator('[data-pdf-surface="locked"]')).toBeVisible({ timeout: 30_000 });
  const locked = page.getByRole('region', { name: 'This PDF is protected.' });
  await locked.getByLabel('Password').fill(OPEN);
  await page.keyboard.press('Enter');
  await pageOneDrawn(page);
  await chooseEditing(page);

  // Remove protection: the permissions password first, then the question, Cancel its default.
  await (await officeMenuItem(page, ['Tools', 'Protect', 'Remove protection'])).click();
  const permissions = page.getByRole('dialog', { name: 'Permissions password' });
  await permissions
    .getByLabel('Permissions password', { exact: true })
    .and(permissions.locator('input'))
    .fill(OWNER);
  await page.keyboard.press('Enter');
  const remove = page.getByRole('dialog', { name: 'Remove protection' });
  await expect(remove).toContainText("Remove this PDF's protection?", { timeout: 30_000 });
  await expect(remove.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.screenshot({ path: test.info().outputPath('pdf-remove-protection-dark.png') });
  await remove.getByRole('button', { name: 'Remove' }).click();
  await expect(remove).toBeHidden({ timeout: 30_000 });
  await expect
    .poll(async () => encrypted(await downloadedPdf(page)), { timeout: 30_000 })
    .toBe(false);

  // Plain again: a reload asks nothing.
  await page.reload();
  await pageOneDrawn(page);
  await expect(page.locator('[data-pdf-surface="locked"]')).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});
