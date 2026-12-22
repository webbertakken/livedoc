import { pageTextsOf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { chooseEditing, downloadedPdf, dropPdf, pageOneDrawn } from './pdf-document-pages';

// Header and footer presets (docs/specs/035-pdf-documents/document-tools.md "Presets"): the dialog's fields kept as a
// named preset, kept by LiveDoc for the person; a later Add chooses it and writes the same footer; a preset is
// deleted after asking.

test('a header and footer preset is kept, chosen for a new set, and deleted', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Report.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  const add = async () => {
    await (await officeMenuItem(page, ['Insert', 'Header and footer', 'Add…'])).click();
    return page.getByRole('dialog', { name: 'Add header and footer' });
  };

  // A footer's words kept as a preset; the dialog cancelled, nothing written.
  let dialog = await add();
  const presetMenu = dialog.getByRole('combobox', { name: 'Preset' });
  await expect(presetMenu).toBeEnabled({ timeout: 15_000 });
  await expect(dialog.getByRole('button', { name: 'Save as preset…' })).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'Footer, centre' }).fill('Chapter folio');
  await dialog.getByRole('button', { name: 'Save as preset…' }).click();
  await dialog.getByRole('textbox', { name: 'Preset name' }).fill('Folio footer');
  await dialog.getByRole('textbox', { name: 'Preset name' }).press('Enter');
  await expect(page.locator('[data-pdf-header-presets-said]')).toHaveText(
    'Preset Folio footer saved.',
  );
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // A new Add: the preset chosen fills the footer, and Add writes it on every page.
  dialog = await add();
  await expect(presetMenu).toBeEnabled({ timeout: 15_000 });
  await presetMenu.selectOption({ label: 'Folio footer' });
  await expect(dialog.getByRole('textbox', { name: 'Footer, centre' })).toHaveValue(
    'Chapter folio',
  );
  await page.screenshot({
    path: test.info().outputPath('pdf-header-presets-chosen.png'),
    animations: 'disabled',
  });
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(dialog).toBeHidden();
  const texts = await pageTextsOf(new Uint8Array(await downloadedPdf(page)));
  expect(texts.every((text) => text.includes('Chapter folio'))).toBe(true);

  // Delete preset asks first; then the menu holds None alone.
  dialog = await add();
  await expect(presetMenu).toBeEnabled({ timeout: 15_000 });
  await presetMenu.selectOption({ label: 'Folio footer' });
  await dialog.getByRole('button', { name: 'Delete preset' }).click();
  await dialog
    .getByRole('group', { name: 'Delete the preset Folio footer?' })
    .getByRole('button', { name: 'Delete' })
    .click();
  await expect(presetMenu.locator('option')).toHaveText(['None']);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.screenshot({
    path: test.info().outputPath('pdf-header-presets-light.png'),
    animations: 'disabled',
  });
  expectNoPageErrors(pageErrors);
});
