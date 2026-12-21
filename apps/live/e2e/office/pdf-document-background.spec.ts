import { pageContentsOf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  pageShot,
  withEditing,
} from './pdf-document-pages';

// Backgrounds (docs/specs/035-pdf-documents/document-tools.md "Backgrounds"): in Editing, Insert > Background > Add…
// opens the fields on a colour; Add draws it behind every page and writes it into the file; Update changes it, and
// Remove takes it out.

test('a background is added, drawn, written, updated and removed', async ({ page, pageErrors }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Report.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  const before = await pageShot(page);

  await (await officeMenuItem(page, ['Insert', 'Background', 'Add…'])).click();
  const dialog = page.getByRole('dialog', { name: 'Add background' });
  await dialog.getByRole('textbox', { name: 'Opacity' }).fill('80');
  await expect(dialog.getByText('Background: #f2f2f2')).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('pdf-background-dialog.png'),
    animations: 'disabled',
  });
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('[data-pdf-background-said]')).toHaveText('Background added.');
  await expect.poll(async () => (await pageShot(page)).equals(before)).toBe(false);
  await page.screenshot({
    path: test.info().outputPath('pdf-background-page.png'),
    animations: 'disabled',
  });
  const contents = await pageContentsOf(new Uint8Array(await downloadedPdf(page)));
  expect(contents).toHaveLength(2);
  for (const content of contents) expect(content).toMatch(/\/Subtype\s*\/Background/);

  // Update opens the one standing at once; Add is not offered over it.
  await (await officeMenuItem(page, ['Insert', 'Background', 'Update…'])).click();
  const update = page.getByRole('dialog', { name: 'Update background' });
  await expect(update.getByRole('textbox', { name: 'Opacity' })).toHaveValue('80');
  await update.getByRole('textbox', { name: 'Opacity' }).fill('40');
  await update.getByRole('button', { name: 'Update', exact: true }).click();
  await expect(page.locator('[data-pdf-background-said]')).toHaveText('Background updated.');

  await (await officeMenuItem(page, ['Insert', 'Background', 'Remove'])).click();
  await expect(page.locator('[data-pdf-background-said]')).toHaveText('Background removed.');
  const after = await pageContentsOf(new Uint8Array(await downloadedPdf(page)));
  expect(after.some((content) => /\/Subtype\s*\/Background/.test(content))).toBe(false);
  expectNoPageErrors(pageErrors);
});
