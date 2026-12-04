import { readFileSync } from 'node:fs';
import { fillablePdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { dropPdf, PAGE_ONE, pageOneDrawn } from './pdf-document-pages';

// A PDF's field data (docs/specs/035-pdf-documents/fields.md "Field data"): Export field data asks the format and
// writes each field's value as shown now; Import field data sets the values the fields take as one undo step, by who
// imported them, and names what it skipped.

const field = (name: string) => `${PAGE_ONE} [data-pdf-field="${name}"]`;

test('field data is exported as XFDF or FDF, and imported as one step that names what it skipped', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Application form.pdf', fillablePdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  const name = page.locator(field('name'));
  await name.click();
  await name.fill('Ada Lovelace');
  await name.press('Enter');
  await page.locator(field('agree')).check();

  // Export: the format asked, XFDF chosen first.
  await (await officeMenuItem(page, ['Tools', 'Fill in', 'Export field data'])).click();
  const dialog = page.getByRole('dialog', { name: 'Export field data' });
  await expect(dialog.getByRole('radio', { name: 'XFDF' })).toBeChecked();
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('pdf-field-data-export.png') });
  const [xfdf] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Export' }).click(),
  ]);
  expect(xfdf.suggestedFilename()).toBe('Application form.xfdf');
  const written = readFileSync((await xfdf.path())!, 'utf8');
  expect(written).toContain('<f href="Application form.pdf"/>');
  expect(written).toContain('<field name="name"><value>Ada Lovelace</value></field>');
  expect(written).toContain('<field name="agree"><value>Yes</value></field>');

  // The same from File > Download > Field data, as FDF.
  await (await officeMenuItem(page, ['File', 'Download', 'Field data'])).click();
  await dialog.getByRole('radio', { name: 'FDF', exact: true }).check();
  const [fdf] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Export' }).click(),
  ]);
  expect(fdf.suggestedFilename()).toBe('Application form.fdf');
  expect(readFileSync((await fdf.path())!, 'latin1')).toContain('<</T (name) /V (Ada Lovelace)>>');

  // Import: the values the fields take, one undo step; what it skipped, named.
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    (await officeMenuItem(page, ['Tools', 'Fill in', 'Import field data'])).click(),
  ]);
  await chooser.setFiles({
    name: 'answers.xfdf',
    mimeType: 'application/vnd.adobe.xfdf',
    buffer: Buffer.from(
      '<?xml version="1.0"?><xfdf xmlns="http://ns.adobe.com/xfdf/"><fields>' +
        '<field name="name"><value>Grace Hopper</value></field>' +
        '<field name="country"><value>Norway</value></field>' +
        '<field name="country-of-birth"><value>USA</value></field>' +
        '</fields></xfdf>',
    ),
  });
  await expect(page.getByText('2 values imported. Skipped: country-of-birth.')).toBeVisible();
  await expect(name).toHaveValue('Grace Hopper');
  await expect(page.locator(field('country'))).toHaveValue('Norway');
  // The page draws the values itself once the engine is told them.
  await page.waitForTimeout(1_500);
  await page.screenshot({ path: test.info().outputPath('pdf-field-data-imported.png') });

  // One step: undo takes both back.
  await page.locator(PAGE_ONE).click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z');
  await expect(name).toHaveValue('Ada Lovelace');
  await expect(page.locator(field('country'))).toHaveValue('');

  // A file that is no field data is refused by name.
  const [again] = await Promise.all([
    page.waitForEvent('filechooser'),
    (await officeMenuItem(page, ['Tools', 'Fill in', 'Import field data'])).click(),
  ]);
  await again.setFiles({
    name: 'notes.xml',
    mimeType: 'text/xml',
    buffer: Buffer.from('<notes/>'),
  });
  await expect(page.getByText('That file holds no field data LiveDoc can read.')).toBeVisible();
  expectNoPageErrors(pageErrors);
});
