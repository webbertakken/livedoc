import { xfaFieldsPdf, xfaPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { downloadedPdf, dropPdf, PAGE_ONE, pageOneDrawn } from './pdf-document-pages';

// An XFA form (docs/specs/035-pdf-documents/fields.md "XFA"): its static pages show with the notice, Learn more says
// what XFA is; a form that is only XFA has nothing to fill; fields beside the XFA are filled, the notice saying first
// that filling removes the XFA data, and the file written holds the value without it.

const NOTICE =
  'This form was made with XFA, an older form technology. LiveDoc shows its static pages.';
const FILLING = 'Filling this form removes its XFA data, so other readers show what you filled in.';

test('a form that is only XFA shows its pages, the notice and what XFA is', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Tax return.pdf', xfaPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  const notice = page.getByRole('status').filter({ hasText: NOTICE });
  await expect(notice).toBeVisible();
  await expect(notice).not.toContainText(FILLING);
  await expect(page.locator(`${PAGE_ONE} [data-pdf-field]`)).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('pdf-xfa-only.png') });

  await notice.getByRole('button', { name: 'Learn more' }).click();
  const dialog = page.getByRole('dialog', { name: 'XFA forms' });
  await expect(dialog).toContainText('XFA is an older way of making PDF forms');
  await expect(dialog).not.toContainText('Filling a field removes');
  // The dialog's entrance settled, for the picture.
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('pdf-xfa-learn-more.png') });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await notice.getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice).toBeHidden();
  expectNoPageErrors(pageErrors);
});

test('fields beside XFA data are filled, said first to remove the data, and written without it', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const stored = xfaFieldsPdf(true);
  await dropPdf(page, 'Membership form.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  // Said before the first value: the fields are read in Reviewing, and the notice adds what filling does.
  const notice = page.getByRole('status').filter({ hasText: NOTICE });
  await expect(notice).toContainText(FILLING, { timeout: 15_000 });
  await page.screenshot({ path: test.info().outputPath('pdf-xfa-fields.png') });
  await notice.getByRole('button', { name: 'Learn more' }).click();
  const dialog = page.getByRole('dialog', { name: 'XFA forms' });
  await expect(dialog).toContainText('Filling a field removes the XFA data');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  const name = page.locator(`${PAGE_ONE} [data-pdf-field="name"]`);
  await expect(name).toHaveAccessibleName('Your name');
  await name.click();
  await name.fill('Grace Hopper');
  await name.press('Enter');
  await expect(name).not.toBeFocused();

  // What the download appends to the stored file: the value, and the AcroForm without its XFA entry.
  const written = new TextDecoder('latin1').decode(
    (await downloadedPdf(page)).subarray(stored.length),
  );
  expect(written).toContain('/V (Grace Hopper)');
  expect(written).toContain('/Fields [4 0 R]');
  expect(written).not.toContain('/XFA');
  expectNoPageErrors(pageErrors);
});
