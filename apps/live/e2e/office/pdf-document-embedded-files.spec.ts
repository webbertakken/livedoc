import { embeddedFilesPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// Changing embedded files (docs/specs/035-pdf-documents/document-tools.md "Changing embedded files"): in Editing,
// Insert > Embedded file adds a file chosen; Edit… renames and describes the file's own; Delete takes one out; the
// download carries them as changed.

test('embedded files are added, edited and deleted, and written', async ({ page, pageErrors }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Carrying.pdf', embeddedFilesPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  const chooser = page.waitForEvent('filechooser');
  await (await officeMenuItem(page, ['Insert', 'Embedded file'])).click();
  await (
    await chooser
  ).setFiles({ name: 'budget.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2\n') });
  const files = page.getByRole('list', { name: 'Embedded files' });
  await expect(files.locator('[data-pdf-embedded-file]')).toHaveCount(3);
  await expect(page.getByText('Embedded file added.')).toBeVisible();

  await files.getByRole('button', { name: 'Edit notes.txt' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit embedded file' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill('minutes.txt');
  await dialog.getByRole('textbox', { name: 'Description' }).fill('As agreed');
  await page.screenshot({
    path: test.info().outputPath('pdf-embedded-edit-dialog.png'),
    animations: 'disabled',
  });
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(files.locator('[data-pdf-embedded-file="f:0"]')).toContainText('As agreed');

  await files.getByRole('button', { name: 'Delete ..run.exe' }).click();
  await expect(files.locator('[data-pdf-embedded-file]')).toHaveCount(2);
  await page.screenshot({
    path: test.info().outputPath('pdf-embedded-editing.png'),
    animations: 'disabled',
  });

  const written = (await downloadedPdf(page)).toString('latin1');
  const appended = written.slice(written.indexOf('%%EOF') + 5);
  expect(appended).toContain('/UF (minutes.txt)');
  expect(appended).toContain('/Desc (As agreed)');
  expect(appended).toContain('(budget.csv)');
  expect(appended).not.toContain('(run.exe)');
  expectNoPageErrors(pageErrors);
});
