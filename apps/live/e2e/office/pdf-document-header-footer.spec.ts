import {
  OTHER_FOOTER,
  OTHER_HEADER,
  OTHER_WATERMARK,
  otherHeadersPdf,
  pageTextsOf,
  textPdf,
} from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// Headers and footers (docs/specs/035-pdf-documents/document-tools.md "Headers and footers", "The dialog"): in
// Editing, Insert > Header and footer > Add… opens the six boxes; a token inserted at the caret, the preview says what
// the set draws on the page in view, and Add writes it; the downloaded file numbers every page; Update opens the set
// again, and Remove takes it out of the file.

test('a footer is added, drawn, written numbered, updated and removed', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Report.pdf', await textPdf(3));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Insert', 'Header and footer', 'Add…'])).click();
  const dialog = page.getByRole('dialog', { name: 'Add header and footer' });
  await expect(dialog.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
  const footer = dialog.getByRole('textbox', { name: 'Footer, centre' });
  await footer.fill('Folio ');
  await dialog.getByRole('combobox', { name: 'Insert token' }).selectOption('page');
  await footer.pressSequentially(' of ');
  await dialog.getByRole('combobox', { name: 'Insert token' }).selectOption('pages');
  await expect(footer).toHaveValue('Folio <<page>> of <<pages>>');
  await dialog.getByRole('textbox', { name: 'Header, left' }).fill('Annual report');
  await expect(
    dialog.getByText('Header, left: Annual report; Footer, centre: Folio 1 of 3'),
  ).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('pdf-header-footer-dialog.png'),
    animations: 'disabled',
  });
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-pdf-header-said]')).toHaveText('Header and footer added.');
  await page.screenshot({
    path: test.info().outputPath('pdf-header-footer-page.png'),
    animations: 'disabled',
  });

  const texts = await pageTextsOf(new Uint8Array(await downloadedPdf(page)));
  expect(texts.map((text) => /Folio \d of 3/.exec(text)?.[0])).toEqual([
    'Folio 1 of 3',
    'Folio 2 of 3',
    'Folio 3 of 3',
  ]);
  expect(texts.every((text) => text.includes('Annual report'))).toBe(true);

  // Update opens the only set at once, its words as written.
  await (await officeMenuItem(page, ['Insert', 'Header and footer', 'Update…'])).click();
  const update = page.getByRole('dialog', { name: 'Update header and footer' });
  await expect(update.getByRole('textbox', { name: 'Footer, centre' })).toHaveValue(
    'Folio <<page>> of <<pages>>',
  );
  await update.getByRole('textbox', { name: 'Header, left' }).fill('Draft report');
  await update.getByRole('button', { name: 'Update', exact: true }).click();
  await expect(page.locator('[data-pdf-header-said]')).toHaveText('Header and footer updated.');

  // Remove takes the set out: the file is as it came.
  await (await officeMenuItem(page, ['Insert', 'Header and footer', 'Remove'])).click();
  await expect(page.locator('[data-pdf-header-said]')).toHaveText('Header and footer removed.');
  const after = await pageTextsOf(new Uint8Array(await downloadedPdf(page)));
  expect(after.some((text) => text.includes('Folio') || text.includes('report'))).toBe(false);
  expectNoPageErrors(pageErrors);
});

// Page numbers (document-tools.md "A set": Page numbers; "The dialog"): Insert > Page numbers opens the footer's centre
// holding the number, caret after it; a style and Start at number every page so, and the even pages take their own.
test('page numbers in a style from a start, the even pages their own', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Numbered.pdf', await textPdf(3));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Insert', 'Page numbers'])).click();
  const dialog = page.getByRole('dialog', { name: 'Add header and footer' });
  const footer = dialog.getByRole('textbox', { name: 'Footer, centre' });
  await expect(footer).toHaveValue('<<page>>');
  await expect(footer).toBeFocused();
  await page.keyboard.type(' folio');
  await expect(footer).toHaveValue('<<page>> folio');
  await dialog.getByRole('combobox', { name: 'Style' }).selectOption('i');
  await dialog.getByRole('textbox', { name: 'Start at' }).fill('2');
  await dialog.getByRole('checkbox', { name: 'Different on even pages' }).check();
  await dialog.getByRole('tab', { name: 'Even pages' }).click();
  await dialog.getByRole('textbox', { name: 'Footer, left' }).fill('<<page>> verso');
  await page.screenshot({
    path: test.info().outputPath('pdf-page-numbers-dialog.png'),
    animations: 'disabled',
  });
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('[data-pdf-header-said]')).toHaveText('Header and footer added.');

  const texts = await pageTextsOf(new Uint8Array(await downloadedPdf(page)));
  expect(texts.map((text) => /\b([ivx]+) (folio|verso)\b/.exec(text)?.slice(1).join(' '))).toEqual([
    'ii folio',
    'iii verso',
    'iv folio',
  ]);
  expectNoPageErrors(pageErrors);
});

test("another program's header and footer are replaced, then removed", async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Acme.pdf', await otherHeadersPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  // Update replaces theirs with a set made in empty fields.
  await (await officeMenuItem(page, ['Insert', 'Header and footer', 'Update…'])).click();
  const dialog = page.getByRole('dialog', { name: 'Update header and footer' });
  await expect(
    dialog.getByText('This replaces the header and footer another program added.'),
  ).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: 'Footer, centre' })).toHaveValue('');
  await dialog.getByRole('textbox', { name: 'Footer, centre' }).fill('Ours <<page>>');
  await page.screenshot({
    path: test.info().outputPath('pdf-header-footer-replacing.png'),
    animations: 'disabled',
  });
  await dialog.getByRole('button', { name: 'Replace', exact: true }).click();
  await expect(page.locator('[data-pdf-header-said]')).toHaveText('Header and footer replaced.');
  const replaced = await pageTextsOf(new Uint8Array(await downloadedPdf(page)));
  expect(replaced.map((text) => /Ours \d/.exec(text)?.[0])).toEqual(['Ours 1', 'Ours 2']);
  for (const text of replaced) {
    expect(text).not.toContain(OTHER_HEADER);
    expect(text).not.toContain(OTHER_FOOTER);
    expect(text).toContain(OTHER_WATERMARK);
  }

  // Undo brings theirs back, all there is: Remove takes them out at once.
  await (await officeMenuItem(page, ['Edit', 'Undo'])).click();
  await (await officeMenuItem(page, ['Insert', 'Header and footer', 'Remove'])).click();
  await expect(page.locator('[data-pdf-header-said]')).toHaveText('Header and footer removed.');
  const removed = await pageTextsOf(new Uint8Array(await downloadedPdf(page)));
  for (const text of removed) {
    expect(text).not.toContain(OTHER_HEADER);
    expect(text).toContain(OTHER_WATERMARK);
  }
  expectNoPageErrors(pageErrors);
});
