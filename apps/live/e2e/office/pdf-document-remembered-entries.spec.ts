import type { Page } from '@playwright/test';
import { fillablePdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { dropPdf, PAGE_ONE, pageOneDrawn } from './pdf-document-pages';

// Remembered entries (docs/specs/035-pdf-documents/fields.md "Filling"): off until turned on in Settings; on, what a
// person typed into a text field and left is offered on a field of the same name in another PDF; numbers only with
// Remember Numbers; Forget All Entries empties them.

const field = (name: string) => `${PAGE_ONE} [data-pdf-field="${name}"]`;

/** Settings > Appearance, where the PDF Documents section is. */
async function pdfSettings(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog
    .getByRole('navigation', { name: 'Settings categories' })
    .getByRole('button', { name: 'Appearance' })
    .click();
  return dialog;
}

/** The entries offered on a field: its list's options. */
const offered = (page: Page, name: string) =>
  page
    .locator(field(name))
    .evaluate((input) =>
      [...((input as HTMLInputElement).list?.options ?? [])].map((option) => option.value),
    );

async function openForm(page: Page, fileName: string) {
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, fileName, fillablePdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
}

async function type(page: Page, name: string, value: string) {
  const box = page.locator(field(name));
  await box.click();
  await box.fill(value);
  await box.press('Enter');
}

test('remembered entries are offered on a field of the same name once turned on, and forgotten', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await openForm(page, 'Application form.pdf');

  // Off until turned on: nothing is kept.
  await type(page, 'name', 'Before');
  const dialog = await pdfSettings(page);
  const remember = dialog.getByRole('switch', { name: 'Remember PDF Form Entries' });
  await expect(remember).not.toBeChecked();
  await expect(dialog.getByRole('switch', { name: 'Remember Numbers' })).toHaveCount(0);
  await remember.click();
  await expect(remember).toBeChecked();
  await expect(dialog.getByRole('switch', { name: 'Remember Numbers' })).not.toBeChecked();
  await expect(dialog.getByRole('button', { name: 'Forget All' })).toBeDisabled();
  await dialog.getByText('Remember PDF Form Entries').scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('pdf-remembered-entries-settings.png') });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // On: a name is kept, a number is not.
  await type(page, 'name', 'Ada Lovelace');
  await type(page, 'name', 'Grace Hopper');
  await type(page, 'name', '12345');

  // Another PDF with a field of the same name offers them, the latest first.
  await openForm(page, 'Second form.pdf');
  await expect.poll(() => offered(page, 'name')).toEqual(['Grace Hopper', 'Ada Lovelace']);

  // Forget All Entries empties them, and nothing is offered.
  const again = await pdfSettings(page);
  const forget = again.getByRole('button', { name: 'Forget All' });
  await expect(forget).toBeEnabled();
  await forget.click();
  await expect(forget).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect.poll(() => offered(page, 'name')).toEqual([]);
  expectNoPageErrors(pageErrors);
});
