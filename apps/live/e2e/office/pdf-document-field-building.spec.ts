import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  chooseMode,
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// The field tools (docs/specs/035-pdf-documents/building-fields.md "The field tools"): Insert > Field ▸ Text field
// takes the tool, a press places "Text 1" on a PDF with no fields; it is filled in Reviewing as any field, and the
// download carries it with its value; the toolbar's Field and F take the tools, and Delete deletes a field built.

test('a field is built, filled, written, and deleted', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Form.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Insert', 'Field', 'Text field'])).click();
  const sheet = (await first.boundingBox())!;
  const perPoint = sheet.width / 612;
  await page.mouse.click(sheet.x + 72 * perPoint, sheet.y + 300 * perPoint);
  const built = page.getByRole('button', { name: 'Text field: Text 1' });
  await expect(built).toBeVisible();
  await expect(built).toHaveAttribute('aria-pressed', 'true');

  // A second, by the toolbar's Field, is named past the first of its word.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Field: Text field', exact: true }).click();
  await page.mouse.click(sheet.x + 72 * perPoint, sheet.y + 360 * perPoint);
  await expect(page.getByRole('button', { name: 'Text field: Text 2' })).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('pdf-field-building.png'),
    animations: 'disabled',
  });

  // Delete takes the selected one out.
  await page.getByRole('button', { name: 'Text field: Text 2' }).focus();
  await page.keyboard.press('Delete');
  await expect(page.getByRole('button', { name: 'Text field: Text 2' })).toHaveCount(0);

  // In Reviewing the field built is filled as any field.
  await chooseMode(page, 'Reviewing');
  const control = page.getByRole('textbox', { name: 'Text 1' });
  await control.click();
  await control.fill('Ada');
  await control.press('Enter');

  const written = (await downloadedPdf(page)).toString('latin1');
  expect(written).toContain('(Text 1)');
  expect(written).toContain('(Ada)');
  expect(written).not.toContain('(Text 2)');
  expectNoPageErrors(pageErrors);
});
