import { balancedPdf, duplicatesPdf, pageTextsOf, taggedPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  sha256,
  withEditing,
} from './pdf-document-pages';

// Tools > Reduce file size (docs/specs/035-pdf-documents/document-tools.md "Reducing file size", "The dialog"): what
// takes the bytes and the Light preset; Reduce shows the result before it is kept; Cancel keeps the file as it was;
// Keep makes the smaller file the stored file; a second Light is no smaller and keeps nothing.

const SIZE_TEXT = /^(\d+ kB|\d+\.\d MB) becomes (\d+ kB|\d+\.\d MB)\.$/;

test('Tools > Reduce file size shows the result first, and Keep makes it the stored file', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const stored = duplicatesPdf();
  await dropPdf(page, 'Brochure.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  // The dialog: what takes the bytes, Light chosen with what it does and costs.
  const open = async () => (await officeMenuItem(page, ['Tools', 'Reduce file size'])).click();
  await open();
  const dialog = page.getByRole('dialog', { name: 'Reduce file size' });
  await expect(dialog.getByRole('row', { name: /Pictures/ })).toBeVisible({ timeout: 30_000 });
  const light = dialog.getByRole('radio', { name: /^Light/ });
  await expect(light).toBeChecked();
  await expect(dialog).toContainText('Nothing you can see changes.');
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('pdf-reduce-dialog.png') });

  // Reduce, then Cancel: the result said, the stored file as it was.
  await dialog.getByRole('button', { name: 'Reduce' }).click();
  await expect(dialog.getByRole('status')).toHaveText(SIZE_TEXT, { timeout: 30_000 });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  expect(sha256(Uint8Array.from(await downloadedPdf(page)))).toBe(sha256(stored));

  // Reduce, then Keep: the stored file is the smaller one, its pages as they were.
  await open();
  await dialog.getByRole('button', { name: 'Reduce' }).click();
  await expect(dialog.getByRole('status')).toHaveText(SIZE_TEXT, { timeout: 30_000 });
  await page.screenshot({ path: test.info().outputPath('pdf-reduce-result.png') });
  await dialog.getByRole('button', { name: 'Keep' }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect
    .poll(async () => (await downloadedPdf(page)).length, { timeout: 30_000 })
    .toBeLessThan(stored.length / 2);
  const reduced = Uint8Array.from(await downloadedPdf(page));
  expect(await pageTextsOf(reduced)).toHaveLength(2);

  // After a reload, a second Light is no smaller, and keeps nothing.
  await page.reload();
  await pageOneDrawn(page);
  await chooseEditing(page);
  await open();
  await dialog.getByRole('button', { name: 'Reduce' }).click();
  await expect(dialog.getByRole('status')).toHaveText(
    'This PDF is already as small as this setting makes it.',
    { timeout: 30_000 },
  );
  await expect(dialog.getByRole('button', { name: 'Keep' })).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('pdf-reduce-not-smaller.png') });
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
  expect(sha256(Uint8Array.from(await downloadedPdf(page)))).toBe(sha256(reduced));
  expectNoPageErrors(pageErrors);
});

// document-tools.md "Balanced, in the file": pictures above the resolution downsampled, photographs as JPEG by the
// engine worker's own canvas; the page still draws every picture.
test('Tools > Reduce file size, Balanced, makes the pictures smaller', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const stored = balancedPdf();
  await dropPdf(page, 'Photos.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Tools', 'Reduce file size'])).click();
  const dialog = page.getByRole('dialog', { name: 'Reduce file size' });
  await dialog.getByRole('radio', { name: /^Balanced/ }).check();
  await expect(dialog).toContainText('Pictures may look softer close up.');
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('pdf-reduce-balanced.png') });
  await dialog.getByRole('button', { name: 'Reduce' }).click();
  await expect(dialog.getByRole('status')).toHaveText(SIZE_TEXT, { timeout: 30_000 });
  await dialog.getByRole('button', { name: 'Keep' }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect
    .poll(async () => (await downloadedPdf(page)).length, { timeout: 30_000 })
    .toBeLessThan(stored.length / 10);
  const reduced = new TextDecoder('latin1').decode(await downloadedPdf(page));
  expect(reduced).toContain('/DCTDecode');
  await pageOneDrawn(page);
  await page.screenshot({ path: test.info().outputPath('pdf-reduced-balanced-page.png') });
  expectNoPageErrors(pageErrors);
});

// document-tools.md "Advanced": the choices open under it; Tags ticked warns, and the rewrite holds no structure tree.
test('Tools > Reduce file size, Advanced, removes what is ticked', async ({ page, pageErrors }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Annual report.pdf', taggedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Tools', 'Reduce file size'])).click();
  const dialog = page.getByRole('dialog', { name: 'Reduce file size' });
  await dialog.getByRole('radio', { name: /^Advanced/ }).check();
  await expect(dialog.getByRole('group', { name: 'Colour pictures' })).toBeVisible();
  await dialog.getByRole('checkbox', { name: /^Tags/ }).check();
  await expect(dialog.getByRole('alert')).toContainText('Screen readers lose the reading order');
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('pdf-reduce-advanced.png') });
  await dialog.getByRole('button', { name: 'Reduce' }).click();
  await expect(dialog.getByRole('status')).toHaveText(SIZE_TEXT, { timeout: 30_000 });
  await dialog.getByRole('button', { name: 'Keep' }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  const untagged = async () =>
    !new TextDecoder('latin1').decode(await downloadedPdf(page)).includes('/StructTreeRoot');
  await expect.poll(untagged, { timeout: 30_000 }).toBe(true);
  expectNoPageErrors(pageErrors);
});
