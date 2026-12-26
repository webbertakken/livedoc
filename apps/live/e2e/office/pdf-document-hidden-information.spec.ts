import {
  croppedPicturesPdf,
  HIDDEN_PAGE_WORDS,
  hiddenInformationPdf,
  hiddenPagesPdf,
  pageTextsOf,
  pictureStreamsOf,
  RED_BLUE_JPEG,
} from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { chooseEditing, downloadedPdf, dropPdf, pageOneDrawn } from './pdf-document-pages';

// Tools > Protect > Remove hidden information (docs/specs/035-pdf-documents/redaction-and-protection.md "Removing
// hidden information", "Its dialog"): what the file holds that a reader does not see, counted by row; Remove takes
// what is ticked away and makes the result the stored file, the title kept.

test('Tools > Protect > Remove hidden information lists what the file hides, and Remove takes it away', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'Documents' }).first()).toBeVisible();
  const stored = hiddenInformationPdf();
  await dropPdf(page, 'Lease.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Tools', 'Protect', 'Remove hidden information'])).click();
  const dialog = page.getByRole('dialog', { name: 'Remove hidden information' });
  const metadata = dialog.getByRole('checkbox', { name: /^Metadata/ });
  await expect(metadata).toBeChecked({ timeout: 30_000 });
  await expect(dialog.getByRole('checkbox', { name: 'Links' })).not.toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: /^Scripts and actions/ })).toBeChecked();
  await expect(dialog).toContainText("This can't be undone.");
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('pdf-hidden-dialog-dark.png') });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.screenshot({ path: test.info().outputPath('pdf-hidden-dialog-light.png') });
  await page.emulateMedia({ colorScheme: 'dark' });

  await dialog.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect
    .poll(async () => (await downloadedPdf(page)).toString('latin1').includes('/Author'), {
      timeout: 30_000,
    })
    .toBe(false);
  const clean = (await downloadedPdf(page)).toString('latin1');
  expect(clean).toContain('(Lease)');
  expect(clean).not.toContain('/JavaScript');
  expect(clean).not.toContain('/Highlight');
  expect(clean).not.toContain('/EmbeddedFile');
  expect(clean).toContain('/Link');
  expectNoPageErrors(pageErrors);
});

test('Remove hidden information lists what pages hide, and takes hidden text and layers away', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Pages.pdf', hiddenPagesPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Tools', 'Protect', 'Remove hidden information'])).click();
  const dialog = page.getByRole('dialog', { name: 'Remove hidden information' });
  await expect(dialog.getByRole('checkbox', { name: /^Hidden text/ })).toBeChecked({
    timeout: 30_000,
  });
  await expect(dialog.getByRole('checkbox', { name: /^Hidden PDF layers/ })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: /^Recognised text/ })).not.toBeChecked();
  // The last letters of a word lie wholly under a square: hidden text, as the four texts not seen at all are.
  await expect(dialog.locator('[data-pdf-hidden-row="hiddenText"]')).toContainText(
    '5 found. On page 1. Removed.',
  );
  await expect(dialog.locator('[data-pdf-hidden-row="overlapping"]')).toContainText('None found');
  await expect(dialog.locator('[data-pdf-hidden-row="otherData"]')).toBeAttached();
  await expect(dialog.locator('[data-pdf-hidden-row="unread"]')).toHaveCount(0);
  await dialog.locator('[data-pdf-hidden-row="hiddenText"]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('pdf-hidden-pages-dark.png') });

  await dialog.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect
    .poll(
      async () =>
        (await pageTextsOf(await downloadedPdf(page)))[0]?.includes(HIDDEN_PAGE_WORDS.invisible),
      {
        timeout: 30_000,
      },
    )
    .toBe(false);
  const texts = await pageTextsOf(await downloadedPdf(page));
  expect(texts[0]).toContain(HIDDEN_PAGE_WORDS.shown);
  expect(texts[1]).toContain(HIDDEN_PAGE_WORDS.recognised);
  expectNoPageErrors(pageErrors);
});

// "Cutting a picture to what shows": a photograph half red and half blue, its page cropped to the red.
test('Remove hidden information cuts a cropped photograph to what its page shows', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'Documents' }).first()).toBeVisible();
  const stored = croppedPicturesPdf(
    [{ content: 'q 100 0 0 100 0 0 cm /Pic Do Q', crop: '0 0 45 100' }],
    RED_BLUE_JPEG,
  );
  await dropPdf(page, 'Photo.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Tools', 'Protect', 'Remove hidden information'])).click();
  const dialog = page.getByRole('dialog', { name: 'Remove hidden information' });
  const row = dialog.locator('[data-pdf-hidden-row="croppedContent"]');
  await expect(row).toContainText('1 found. On page 1.', { timeout: 30_000 });
  await expect(row.getByRole('checkbox')).toBeChecked();
  await row.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('pdf-hidden-cropped-picture.png') });
  await dialog.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });

  // The photograph is a JPEG still, made by the browser, and cut: named so, and no pixel of it blue.
  await expect
    .poll(async () => (await downloadedPdf(page)).toString('latin1').includes('/LDCut'), {
      timeout: 30_000,
    })
    .toBe(true);
  const [photo] = await pictureStreamsOf(await downloadedPdf(page));
  expect(photo!.getName('Filter')?.value).toBe('DCTDecode');
  const blue = await page.evaluate(
    async (bytes) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)]));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const pen = canvas.getContext('2d')!;
      pen.drawImage(bitmap, 0, 0);
      const { data } = pen.getImageData(0, 0, bitmap.width, bitmap.height);
      return data.some((n, at) => at % 4 === 2 && n > 150);
    },
    [...photo!.data],
  );
  expect(blue).toBe(false);
  expectNoPageErrors(pageErrors);
});
