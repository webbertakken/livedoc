import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { dropPdf, pageOneDrawn } from './pdf-document-pages';

// File > Make a copy (docs/specs/035-pdf-documents/live-editing-and-storage.md "Copies, the Trash and versions"): the
// Copy document dialog asks the name and whether comments come, and the copy opens in a new tab, its pages drawn.

test('Make a copy of a PDF asks what the copy keeps, then opens it', async ({
  page,
  context,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Lease.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  await (await officeMenuItem(page, ['File', 'Make a copy'])).click();
  const dialog = page.getByRole('dialog', { name: 'Copy document' });
  await expect(dialog.getByRole('textbox', { name: 'Name' })).toHaveValue('Copy of Lease');
  const comments = dialog.getByRole('checkbox', { name: 'Copy comments' });
  await expect(comments).not.toBeChecked();
  await comments.check();
  await expect(dialog.getByRole('checkbox', { name: 'Include resolved comments' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-make-a-copy-dark.png') });

  const opened = context.waitForEvent('page');
  await dialog.getByRole('button', { name: 'Make a copy' }).click();
  const copy = await opened;
  await copy.waitForURL(/\/document\//, { timeout: 30_000 });
  expect(copy.url()).not.toBe(page.url());
  await pageOneDrawn(copy);
  await expect(copy.getByRole('textbox', { name: 'Rename' })).toHaveValue('Copy of Lease');

  expectNoPageErrors(pageErrors);
});
