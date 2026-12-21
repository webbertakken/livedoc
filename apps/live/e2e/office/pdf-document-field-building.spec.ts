import {
  fillablePdf,
  flatFormPdf,
  radioFormPdf,
  scriptedPdf,
  textPdf,
} from '@livedoc/pdf-documents/testing';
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

// A field's General properties (building-fields.md "Properties"): a double-click opens the Field panel; the name, the
// tooltip, Required, a type and the lock are taken, shown live (the tooltip names the field in Reviewing) and the
// field written into the file as a date field.
test('a field built takes its General properties', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Properties.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Insert', 'Field', 'Text field'])).click();
  const sheet = (await first.boundingBox())!;
  const perPoint = sheet.width / 612;
  await page.mouse.click(sheet.x + 72 * perPoint, sheet.y + 300 * perPoint);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Text field: Text 1' }).dblclick();

  const panel = page.getByRole('complementary', { name: 'Field' });
  await expect(panel.getByText('Add a tooltip.', { exact: false })).toBeVisible();
  const name = panel.getByLabel('Name');
  await expect(name).toBeFocused();
  await name.fill('applicant');
  await name.press('Enter');
  await expect(page.getByRole('button', { name: 'Text field: applicant' })).toBeVisible();
  const tooltip = panel.getByLabel('Tooltip');
  await tooltip.fill('Your full name');
  await tooltip.press('Enter');
  await panel.getByLabel('Required').check();
  await expect(panel.getByText('Add a tooltip.', { exact: false })).toHaveCount(0);

  // A type within its family, asked first; then locked, its other properties dimmed.
  await panel.getByLabel('Type').selectOption('date');
  await panel.getByRole('button', { name: 'Change type' }).click();
  await expect(page.getByRole('button', { name: 'Date field: applicant' })).toBeVisible();

  // Its look: a thick dashed border and Times 18, drawn on the page as the file shown has them.
  await panel.getByRole('tab', { name: 'Look' }).click();
  await panel.getByLabel('Line width').selectOption('3');
  await panel.getByLabel('Border style').selectOption('dashed');
  await panel.getByLabel('Font', { exact: true }).selectOption('Times-Roman');
  await panel.getByLabel('Font size').selectOption('18');
  await page.screenshot({
    path: test.info().outputPath('pdf-field-look.png'),
    animations: 'disabled',
  });
  await panel.getByRole('tab', { name: 'General' }).click();
  await panel.getByLabel('Locked').check();
  await expect(panel.getByLabel('Name')).toBeDisabled();
  await page.screenshot({
    path: test.info().outputPath('pdf-field-properties.png'),
    animations: 'disabled',
  });

  // In Reviewing the tooltip names the field, as any field of a file.
  await chooseMode(page, 'Reviewing');
  const control = page.getByRole('textbox', { name: 'Your full name', exact: true });
  await control.click();
  await control.fill('2026-12-20');
  await control.press('Enter');

  const written = (await downloadedPdf(page)).toString('latin1');
  expect(written).toContain('(applicant)');
  expect(written).toContain('AFDate_FormatEx');
  expect(written).toMatch(/\/TiRo 18 Tf/);
  expect(written).toMatch(/\/S\s*\/D\b/);
  expect(written).toContain('(Your full name)');
  expect(written).toMatch(/\/Ff 2\b/);
  expect(written).not.toContain('(Text 1)');
  expectNoPageErrors(pageErrors);
});

// A field of the file (building-fields.md "A field of the file"): a double-click on its place opens Field on it, its
// name and type kept; its tooltip and Read-only are taken, read back from the file shown, and written onto its own
// keys, never as a new field; a place moved by the keys is written as its widget's Rect; a place deleted leaves the
// file with its field; a duplicate of it is a field built here.
test('a field of the file takes its General properties and is moved', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Fillable.pdf', fillablePdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  await (await officeMenuItem(page, ['Tools', 'Prepare fields'])).click();

  await page.getByRole('button', { name: 'Text field: name' }).dblclick();
  const panel = page.getByRole('complementary', { name: 'Field' });
  await expect(panel.getByLabel('Name')).toHaveValue('name');
  await expect(panel.getByText('A field of the file keeps its name and type.')).toBeVisible();
  await expect(panel.getByRole('tab')).toHaveText([
    'General',
    'Look',
    'Options',
    'Format',
    'Calculate',
  ]);
  const tooltip = panel.getByLabel('Tooltip');
  await expect(tooltip).toHaveValue('Your name');
  await tooltip.fill('Full name');
  await tooltip.press('Enter');
  await panel.getByLabel('Read-only').check();
  await panel.getByLabel('Visibility').selectOption('no-print');
  await page.screenshot({
    path: test.info().outputPath('pdf-file-field-properties.png'),
    animations: 'disabled',
  });

  // Selected again, its General reads back as changed.
  await page.getByRole('button', { name: 'Text field: notes' }).click();
  await page.getByRole('button', { name: 'Text field: name' }).click();
  await expect(panel.getByLabel('Tooltip')).toHaveValue('Full name');
  await expect(panel.getByLabel('Read-only')).toBeChecked();

  // building-fields.md "Arranging fields": the tick box moved 10 points right by ⇧→, 1 more by →.
  const agree = page.getByRole('button', { name: 'Tick box: agree' });
  await agree.click();
  await agree.press('Shift+ArrowRight');
  await agree.press('ArrowRight');

  // The notes field deleted by Delete: gone from the page and from the file.
  const notes = page.getByRole('button', { name: 'Text field: notes' });
  await notes.click();
  await notes.press('Delete');
  await expect(notes).toHaveCount(0);

  // "A field of the file copied": Edit > Duplicate makes a field built here beside the name, its tooltip with it.
  await page.getByRole('button', { name: 'Text field: name' }).click();
  await (await officeMenuItem(page, ['Edit', 'Duplicate'])).click();
  await expect(page.getByRole('button', { name: 'Text field: Text 1' })).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('pdf-file-field-duplicated.png'),
    animations: 'disabled',
  });

  const written = (await downloadedPdf(page)).toString('latin1');
  expect(written).toContain('(Full name)');
  expect(written).toContain('/T (Text 1)');
  expect(written).toMatch(/\/Ff 1\b/);
  expect(written).toMatch(/\/Rect\s*\[\s*191 515 207 531\s*\]/);
  expect(written).toMatch(/\/Fields\s*\[(?![^\]]*\b5 0 R)[^\]]*\]\s*[^]*$/);
  expectNoPageErrors(pageErrors);
});

// A field of the file's Look (building-fields.md "A field of the file": Look): read from the file first, its size the
// form's DA; a font, size and border style chosen are written onto its own DA and BS, and the place drawn again in them.
test('a field of the file takes its Look', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Fillable.pdf', fillablePdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  await (await officeMenuItem(page, ['Tools', 'Prepare fields'])).click();

  await page.getByRole('button', { name: 'Text field: name' }).dblclick();
  const panel = page.getByRole('complementary', { name: 'Field' });
  await panel.getByRole('tab', { name: 'Look' }).click();
  await expect(panel.getByLabel('Font size')).toHaveValue('11');
  await panel.getByLabel('Font size').selectOption('18');
  await panel.getByLabel('Font', { exact: true }).selectOption('Times-Roman');
  await panel.getByLabel('Border style').selectOption('dashed');
  await page.screenshot({
    path: test.info().outputPath('pdf-file-field-look.png'),
    animations: 'disabled',
  });

  // Selected again, its Look reads back as changed.
  await page.getByRole('button', { name: 'Text field: notes' }).click();
  await page.getByRole('button', { name: 'Text field: name' }).click();
  await expect(panel.getByLabel('Font size')).toHaveValue('18');

  const written = (await downloadedPdf(page)).toString('latin1');
  expect(written).toContain('(/TiRo 18 Tf 0 g)');
  expect(written).toMatch(/\/S\s*\/D\b/);
  expectNoPageErrors(pageErrors);
});

// A field of the file's Options (building-fields.md "A field of the file": Options): read from the file first, the
// postcode's limit and comb; an alignment, a comb taken off, a tick box's glyph and default written onto its own Q,
// Ff, MK CA and DV; its on value kept the file's.
test('a field of the file takes its Options', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Fillable.pdf', fillablePdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  await (await officeMenuItem(page, ['Tools', 'Prepare fields'])).click();

  const postcode = page.getByRole('button', { name: 'Text field: postcode' });
  await postcode.dblclick();
  const panel = page.getByRole('complementary', { name: 'Field' });
  await panel.getByRole('tab', { name: 'Options' }).click();
  await expect(panel.getByLabel('Character limit')).toHaveValue('6');
  await expect(panel.getByLabel('Comb')).toBeChecked();
  // The page as drawn under the postcode's place, its comb's boxes, before the comb is taken off.
  const area = (await postcode.boundingBox())!;
  const drawn = () => page.screenshot({ clip: area, animations: 'disabled' });
  const combed = await drawn();
  await panel.getByLabel('Alignment').selectOption('centre');
  await panel.getByLabel('Comb').uncheck();
  // "A place whose Options changed is drawn again": the file shown draws it with no comb.
  await expect.poll(async () => (await drawn()).equals(combed), { timeout: 15_000 }).toBe(false);

  await page.getByRole('button', { name: 'Tick box: agree' }).click();
  await expect(panel.getByLabel('On value')).toHaveValue('Yes');
  await expect(panel.getByText('A field of the file keeps its on value.')).toBeVisible();
  await panel.getByLabel('Glyph').selectOption('cross');
  await panel.getByLabel('Ticked by default').check();
  await page.screenshot({
    path: test.info().outputPath('pdf-file-field-options.png'),
    animations: 'disabled',
  });

  const written = (await downloadedPdf(page)).toString('latin1');
  expect(written).toMatch(/\/Q 1\b/);
  expect(written).toContain('/CA (8)');
  expect(written).toMatch(/\/DV \/Yes\b/);
  expectNoPageErrors(pageErrors);
});

// A field of the file's Format, Validate and Calculate (building-fields.md "A field of the file"): read from its own
// scripts; a custom script shown read-only and removed; a format chosen written onto its AA, the place drawn again in it.
test('a field of the file takes its Format and loses its custom script', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Order form.pdf', scriptedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  await (await officeMenuItem(page, ['Tools', 'Prepare fields'])).click();

  await page.getByRole('button', { name: 'Text field: shout' }).dblclick();
  const panel = page.getByRole('complementary', { name: 'Field' });
  await panel.getByRole('tab', { name: 'Format' }).click();
  const custom = panel.getByRole('group', { name: 'Custom script (not run by LiveDoc)' });
  await expect(custom.getByLabel('Script')).toHaveText('event.value = event.value.toUpperCase();');
  await page.screenshot({
    path: test.info().outputPath('pdf-file-field-custom-script.png'),
    animations: 'disabled',
  });
  await custom.getByRole('button', { name: 'Remove script' }).click();
  await expect(custom).toHaveCount(0);
  await expect(panel.getByLabel('Category')).toHaveValue('none');

  // The price's range read from its validation.
  await page.getByRole('button', { name: 'Text field: price' }).click();
  await panel.getByRole('tab', { name: 'Validate' }).click();
  await expect(panel.getByLabel('At most')).toHaveValue('1000');

  // The quantity, 2 with no decimals, drawn again with two.
  const qty = page.getByRole('button', { name: 'Text field: qty' });
  await qty.click();
  await panel.getByRole('tab', { name: 'Format' }).click();
  await expect(panel.getByLabel('Category')).toHaveValue('number');
  await expect(panel.getByLabel('Decimals')).toHaveValue('0');
  const area = (await qty.boundingBox())!;
  const drawn = () => page.screenshot({ clip: area, animations: 'disabled' });
  const before = await drawn();
  await panel.getByLabel('Decimals').selectOption('2');
  await expect.poll(async () => (await drawn()).equals(before), { timeout: 15_000 }).toBe(false);
  await page.screenshot({
    path: test.info().outputPath('pdf-file-field-format.png'),
    animations: 'disabled',
  });

  // Written as an addition: the stored file stays its prefix, the fields' own keys written again after it.
  const written = (await downloadedPdf(page)).toString('latin1');
  const added = written.slice(written.indexOf('%%EOF'));
  expect(added).toContain('/T (shout)');
  expect(added).not.toContain('toUpperCase');
  expect(added).toContain('AFNumber_Format\\(2, 1, 0, 0, "", true\\);');
  expectNoPageErrors(pageErrors);
});

// A text field's Options (building-fields.md "Properties": Options): alignment, default value, a limit and the comb,
// shown live; in Reviewing the field holds its default value and takes no more than its limit; the download carries
// them as `Q`, `DV` and `MaxLen`.
test('a text field built takes its Options', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Options.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Insert', 'Field', 'Text field'])).click();
  const sheet = (await first.boundingBox())!;
  const perPoint = sheet.width / 612;
  await page.mouse.click(sheet.x + 72 * perPoint, sheet.y + 300 * perPoint);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Text field: Text 1' }).dblclick();

  const panel = page.getByRole('complementary', { name: 'Field' });
  await panel.getByRole('tab', { name: 'Options' }).click();
  await panel.getByLabel('Alignment').selectOption('right');
  const limit = panel.getByLabel('Character limit');
  await limit.fill('6');
  await limit.press('Enter');
  await panel.getByLabel('Comb').check();
  const value = panel.getByLabel('Default value');
  await value.fill('AB12');
  await value.press('Enter');
  await expect(panel.getByLabel('Comb')).toBeChecked();
  await page.screenshot({
    path: test.info().outputPath('pdf-field-options.png'),
    animations: 'disabled',
  });

  // In Reviewing the field holds its default value and takes six characters at most.
  await chooseMode(page, 'Reviewing');
  const control = page.getByRole('textbox', { name: 'Text 1', exact: true });
  await expect(control).toHaveValue('AB12');
  await expect(control).toHaveAttribute('maxlength', '6');

  const written = (await downloadedPdf(page)).toString('latin1');
  expect(written).toMatch(/\/MaxLen 6\b/);
  expect(written).toMatch(/\/Q 2\b/);
  expect(written).toContain('/DV (AB12)');
  expectNoPageErrors(pageErrors);
});

// A tick box's Options (building-fields.md "Properties": Options): a star, its on value and ticked by default; in
// Reviewing it is ticked before anyone ticks it; the download carries the glyph as `MK` `CA` and the default as `DV`.
test('a tick box built takes its Options', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Ticks.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Insert', 'Field', 'Tick box'])).click();
  const sheet = (await first.boundingBox())!;
  const perPoint = sheet.width / 612;
  await page.mouse.click(sheet.x + 72 * perPoint, sheet.y + 300 * perPoint);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Tick box: Tick box 1' }).dblclick();

  const panel = page.getByRole('complementary', { name: 'Field' });
  await panel.getByRole('tab', { name: 'Options' }).click();
  await panel.getByLabel('Glyph').selectOption('star');
  const on = panel.getByLabel('On value');
  await on.fill('Off');
  await on.press('Enter');
  await expect(panel.getByRole('alert')).toHaveText('Use 1 to 255 characters, other than Off.');
  await on.fill('Sure');
  await on.press('Enter');
  await panel.getByLabel('Ticked by default').check();
  await page.screenshot({
    path: test.info().outputPath('pdf-field-tick-options.png'),
    animations: 'disabled',
  });

  await chooseMode(page, 'Reviewing');
  await expect(page.getByRole('checkbox', { name: 'Tick box 1' })).toBeChecked();

  const written = (await downloadedPdf(page)).toString('latin1');
  expect(written).toMatch(/\/DV \/Sure\b/);
  expect(written).toMatch(/\/CA \(H\)/);
  expectNoPageErrors(pageErrors);
});

// A dropdown's Options (building-fields.md "Properties": Options): an option renamed and given a stored value, made
// the default; in Reviewing the dropdown shows it before anyone chooses; the download carries the pair in `Opt` and
// the stored value as `DV`.
test('a dropdown built takes its Options', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Choices.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Insert', 'Field', 'Dropdown'])).click();
  const sheet = (await first.boundingBox())!;
  const perPoint = sheet.width / 612;
  await page.mouse.click(sheet.x + 72 * perPoint, sheet.y + 300 * perPoint);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Dropdown: Dropdown 1' }).dblclick();

  const panel = page.getByRole('complementary', { name: 'Field' });
  await panel.getByRole('tab', { name: 'Options' }).click();
  const name = panel.getByLabel('Option 1', { exact: true });
  await name.fill('Pear');
  await name.press('Enter');
  const value = panel.getByLabel('Stored value of option 1');
  await value.fill('P');
  await value.press('Enter');
  await panel.getByLabel('Default option').selectOption({ label: 'Pear' });
  await panel.getByRole('button', { name: 'Remove option 3' }).click();
  await expect(panel.getByLabel('Option 3', { exact: true })).toHaveCount(0);
  await page.screenshot({
    path: test.info().outputPath('pdf-field-choice-options.png'),
    animations: 'disabled',
  });

  await chooseMode(page, 'Reviewing');
  await expect(page.getByRole('combobox', { name: 'Dropdown 1' })).toHaveValue('Pear');

  const written = (await downloadedPdf(page)).toString('latin1');
  expect(written).toMatch(/\[\s*\(P\)\s*\(Pear\)\s*\]/);
  expect(written).toMatch(/\/DV \(P\)/);
  expect(written).not.toContain('(Option 3)');
  expectNoPageErrors(pageErrors);
});

// A button's Options (building-fields.md "Properties": Options): a label and Go to a page; the download carries the
// label as `MK` `CA` and the go-to as the button's action.
test('a button built takes its Options', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Buttons.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Insert', 'Field', 'Button'])).click();
  const sheet = (await first.boundingBox())!;
  const perPoint = sheet.width / 612;
  await page.mouse.click(sheet.x + 72 * perPoint, sheet.y + 300 * perPoint);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Button: Button 1' }).dblclick();

  const panel = page.getByRole('complementary', { name: 'Field' });
  await panel.getByRole('tab', { name: 'Options' }).click();
  const label = panel.getByLabel('Label');
  await label.fill('Next page');
  await label.press('Enter');
  await panel.getByLabel('Action').selectOption('page');
  await panel.getByLabel('Page', { exact: true }).selectOption({ label: 'Page 2' });
  await expect(panel.getByLabel('Page', { exact: true })).toHaveValue('1');
  await page.screenshot({
    path: test.info().outputPath('pdf-field-button-options.png'),
    animations: 'disabled',
  });

  const written = (await downloadedPdf(page)).toString('latin1');
  expect(written).toContain('/CA (Next page)');
  expect(written).toMatch(/\/S \/GoTo/);
  expectNoPageErrors(pageErrors);
});

// A text field's Format (building-fields.md "Properties": Format): Number in dollars; in Reviewing a value that is no
// number is refused as any field of a file's is; the download carries Acrobat's format and keystroke calls.
test('a text field built takes its Format', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Format.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Insert', 'Field', 'Text field'])).click();
  const sheet = (await first.boundingBox())!;
  const perPoint = sheet.width / 612;
  await page.mouse.click(sheet.x + 72 * perPoint, sheet.y + 300 * perPoint);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Text field: Text 1' }).dblclick();

  const panel = page.getByRole('complementary', { name: 'Field' });
  await panel.getByRole('tab', { name: 'Format' }).click();
  await panel.getByLabel('Category').selectOption('number');
  await panel.getByLabel('Currency', { exact: true }).selectOption('$');
  await expect(panel.getByLabel('Currency side')).toHaveValue('before');
  await page.screenshot({
    path: test.info().outputPath('pdf-field-format.png'),
    animations: 'disabled',
  });

  await chooseMode(page, 'Reviewing');
  const control = page.getByRole('textbox', { name: 'Text 1', exact: true });
  await control.click();
  await control.fill('abc');
  await control.press('Enter');
  await expect(page.getByText('Enter a number.')).toBeVisible();
  await control.fill('1234.5');
  await control.press('Enter');

  const written = (await downloadedPdf(page)).toString('latin1');
  // A string's brackets are escaped in the file.
  expect(written).toMatch(/AFNumber_Format\\\(2, 0, 0, 0, "\$", true\\\)/);
  expect(written).toMatch(/AFNumber_Keystroke\\\(2, 0, 0, 0, "\$", true\\\)/);
  expectNoPageErrors(pageErrors);
});

// A text field's Calculate (building-fields.md "Properties": Calculate): Total, the sum of Amount; in Reviewing it
// follows the value filled, as any calculated field of a file's does; the download carries Acrobat's call and the
// form's calculation order.
test('a text field built takes its Calculate', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Sums.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  await chooseEditing(page);

  const sheet = (await first.boundingBox())!;
  const perPoint = sheet.width / 612;
  await (await officeMenuItem(page, ['Insert', 'Field', 'Text field'])).click();
  await page.mouse.click(sheet.x + 72 * perPoint, sheet.y + 300 * perPoint);
  await (await officeMenuItem(page, ['Insert', 'Field', 'Text field'])).click();
  await page.mouse.click(sheet.x + 72 * perPoint, sheet.y + 360 * perPoint);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Text field: Text 2' }).dblclick();

  const panel = page.getByRole('complementary', { name: 'Field' });
  await panel.getByRole('tab', { name: 'Calculate' }).click();
  await panel.getByLabel('Calculation').selectOption('SUM');
  await panel.getByLabel('Text 1', { exact: true }).check();
  await page.screenshot({
    path: test.info().outputPath('pdf-field-calculate.png'),
    animations: 'disabled',
  });

  await chooseMode(page, 'Reviewing');
  const amount = page.getByRole('textbox', { name: 'Text 1', exact: true });
  await amount.click();
  await amount.fill('5');
  await amount.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Text 2', exact: true })).toHaveValue('5');

  const written = (await downloadedPdf(page)).toString('latin1');
  expect(written).toMatch(/AFSimple_Calculate\\\("SUM", new Array\\\("Text 1"\\\)\\\)/);
  expect(written).toMatch(/\/CO \[/);
  expectNoPageErrors(pageErrors);
});

// Arranging a field (building-fields.md "Arranging fields": Moving and resizing, The keys): a drag moves Text 1, its
// right handle widens it, ⇧→ moves it further and ⌥↓ makes it taller; the download carries its new box as its
// widget's Rect.
test('a field built is moved and resized', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Arrange.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Insert', 'Field', 'Text field'])).click();
  const sheet = (await first.boundingBox())!;
  const perPoint = sheet.width / 612;
  const at = (x: number, y: number) => [sheet.x + x * perPoint, sheet.y + y * perPoint] as const;
  await page.mouse.click(...at(72, 300));
  await page.keyboard.press('Escape');
  const built = page.getByRole('button', { name: 'Text field: Text 1' });
  // Made, it holds the focus: the keys reach it at once.
  await expect(built).toBeFocused();

  // A drag 50 points right and 40 down: its box from (72, 300) to (122, 340) as the page shows.
  await page.mouse.move(...at(100, 310));
  await page.mouse.down();
  await page.mouse.move(...at(125, 330), { steps: 4 });
  await page.mouse.move(...at(150, 350), { steps: 4 });
  await page.mouse.up();
  await expect
    .poll(async () => Math.round(((await built.boundingBox())!.x - sheet.x) / perPoint))
    .toBe(122);

  // The right handle taken 56 points right: 200 wide.
  const right = page.locator('[data-pdf-built-field-handle="e"]');
  const handle = (await right.boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(...at(300, 351), { steps: 4 });
  await page.mouse.move(...at(322, 351), { steps: 4 });
  await page.mouse.up();
  await expect
    .poll(async () => Math.round((await built.boundingBox())!.width / perPoint))
    .toBe(200);

  // ⇧→ moves it 10 points; ⌥↓ twice makes it 2 points taller, its bottom moving.
  await built.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Alt+ArrowDown');
  await page.keyboard.press('Alt+ArrowDown');
  await expect
    .poll(async () => Math.round((await built.boundingBox())!.height / perPoint))
    .toBe(24);
  await page.screenshot({
    path: test.info().outputPath('pdf-field-arranged.png'),
    animations: 'disabled',
  });

  // From the top left (132, 340) as the page shows, 200 by 24: in page space [132 428 332 452].
  const written = (await downloadedPdf(page)).toString('latin1');
  // The pointer is read in fractions of a point: each side is rounded.
  const rects = [...written.matchAll(/\/Rect\s*\[([^\]]+)\]/g)].map(([, numbers]) =>
    numbers!
      .trim()
      .split(/\s+/)
      .map((n) => Math.round(Number(n))),
  );
  expect(rects).toContainEqual([132, 428, 332, 452]);
  expectNoPageErrors(pageErrors);
});

// Several fields arranged (building-fields.md "Arranging fields": Several selected, Aligning, The align keys,
// Centring on the page, Duplicate): a rectangle selects Text 1 and Text 2, L aligns them left, Format > Centre on
// page ▸ Across centres them as one and Edit > Duplicate copies them; the download carries every box.
test('fields built are selected together and aligned', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Align.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Insert', 'Field', 'Text field'])).click();
  const sheet = (await first.boundingBox())!;
  const perPoint = sheet.width / 612;
  const at = (x: number, y: number) => [sheet.x + x * perPoint, sheet.y + y * perPoint] as const;
  // High on the page, clear of the zoom bar at the window's foot.
  await page.mouse.click(...at(72, 150));
  await page.mouse.click(...at(200, 200));
  await page.keyboard.press('Escape');
  const one = page.getByRole('button', { name: 'Text field: Text 1' });
  const two = page.getByRole('button', { name: 'Text field: Text 2' });

  // A rectangle from empty space touching both selects both.
  await page.mouse.move(...at(40, 130));
  await page.mouse.down();
  await page.mouse.move(...at(150, 180), { steps: 4 });
  await page.mouse.move(...at(260, 230), { steps: 4 });
  await page.mouse.up();
  await expect(one).toHaveAttribute('aria-pressed', 'true');
  await expect(two).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-pdf-built-field-handle]')).toHaveCount(0);

  await two.focus();
  await page.keyboard.press('l');
  await expect
    .poll(async () => Math.round(((await two.boundingBox())!.x - sheet.x) / perPoint))
    .toBe(72);
  await (await officeMenuItem(page, ['Format', 'Centre on page', 'Across'])).click();
  await expect
    .poll(async () => Math.round(((await one.boundingBox())!.x - sheet.x) / perPoint))
    .toBe(234);
  await page.screenshot({
    path: test.info().outputPath('pdf-field-aligned.png'),
    animations: 'disabled',
  });

  // Edit > Duplicate copies both a step on, each its own field, the copies selected.
  await (await officeMenuItem(page, ['Edit', 'Duplicate'])).click();
  await expect(page.getByRole('button', { name: 'Text field: Text 3' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('button', { name: 'Text field: Text 4' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(one).toHaveAttribute('aria-pressed', 'false');

  const written = (await downloadedPdf(page)).toString('latin1');
  const rects = [...written.matchAll(/\/Rect\s*\[([^\]]+)\]/g)].map(([, numbers]) =>
    numbers!
      .trim()
      .split(/\s+/)
      .map((n) => Math.round(Number(n))),
  );
  expect(rects).toContainEqual([234, 620, 378, 642]);
  expect(rects).toContainEqual([234, 570, 378, 592]);
  expect(rects).toContainEqual([244, 610, 388, 632]);
  expect(written).toContain('(Text 4)');
  expectNoPageErrors(pageErrors);
});

// A grid of copies (building-fields.md "Arranging fields": The copies' grid): Format > Create multiple copies… makes
// Text 1 a grid of 2 across and 2 down, 2 mm apart, each copy its own field; the download carries the grid's far cell.
test('a grid of copies is made of a field built', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Grid.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Insert', 'Field', 'Text field'])).click();
  const sheet = (await first.boundingBox())!;
  const perPoint = sheet.width / 612;
  await page.mouse.click(sheet.x + 72 * perPoint, sheet.y + 150 * perPoint);
  await page.keyboard.press('Escape');

  await (await officeMenuItem(page, ['Format', 'Create multiple copies…'])).click();
  const dialog = page.getByRole('dialog', { name: 'Create multiple copies' });
  await dialog.getByLabel('Across', { exact: true }).fill('2');
  await page.screenshot({
    path: test.info().outputPath('pdf-field-grid.png'),
    animations: 'disabled',
  });
  await dialog.getByRole('button', { name: 'Make copies' }).click();
  await expect(dialog).toHaveCount(0);
  for (const name of ['Text 1', 'Text 2', 'Text 3', 'Text 4'])
    await expect(page.getByRole('button', { name: `Text field: ${name}` })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

  // Text 1 from (72, 150) as the page shows, 144 by 22; 2 mm is 5.67 points: the far cell from 221.67 across and
  // 177.67 down, in page space [221.67 592.33 365.67 614.33].
  const written = (await downloadedPdf(page)).toString('latin1');
  const rects = [...written.matchAll(/\/Rect\s*\[([^\]]+)\]/g)].map(([, numbers]) =>
    numbers!
      .trim()
      .split(/\s+/)
      .map((n) => Math.round(Number(n))),
  );
  expect(rects).toContainEqual([222, 592, 366, 614]);
  expect(written).toContain('(Text 4)');
  expectNoPageErrors(pageErrors);
});

// Across pages (building-fields.md "Arranging fields": Across pages): Format > Duplicate across pages… copies Text 1
// onto every other page of three, the same field; the download carries one field shown in three boxes.
test('a field built is duplicated across pages', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Across.pdf', await textPdf(3));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Insert', 'Field', 'Text field'])).click();
  const sheet = (await first.boundingBox())!;
  const perPoint = sheet.width / 612;
  await page.mouse.click(sheet.x + 72 * perPoint, sheet.y + 150 * perPoint);
  await page.keyboard.press('Escape');

  await (await officeMenuItem(page, ['Format', 'Duplicate across pages…'])).click();
  const dialog = page.getByRole('dialog', { name: 'Duplicate across pages' });
  await expect(dialog.getByRole('checkbox', { name: 'Same field on every page' })).toBeChecked();
  await page.screenshot({
    path: test.info().outputPath('pdf-field-across-pages.png'),
    animations: 'disabled',
  });
  await dialog.getByRole('button', { name: 'Duplicate' }).click();
  await expect(dialog).toHaveCount(0);

  // Text 1 from (72, 150) as the page shows, 144 by 22: [72 620 216 642] in page space, on each of the three pages.
  const written = (await downloadedPdf(page)).toString('latin1');
  const rects = [...written.matchAll(/\/Rect\s*\[([^\]]+)\]/g)].map(([, numbers]) =>
    numbers!
      .trim()
      .split(/\s+/)
      .map((n) => Math.round(Number(n)))
      .join(' '),
  );
  expect(rects.filter((rect) => rect === '72 620 216 642')).toHaveLength(3);
  expect(written.match(/\/T\s*\(Text 1\)/g)).toHaveLength(1);
  expectNoPageErrors(pageErrors);
});

// Copy and paste (building-fields.md "Arranging fields": Copy and paste): ⌘C puts Text 1 on the clipboard as
// `livedoc.pdf-content`; Edit > Paste puts Text 2 a step on, selected; the download carries both.
test('a field built is copied and pasted', async ({ page, context, pageErrors }) => {
  test.setTimeout(180_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Clipboard.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Insert', 'Field', 'Text field'])).click();
  const sheet = (await first.boundingBox())!;
  const perPoint = sheet.width / 612;
  await page.mouse.click(sheet.x + 72 * perPoint, sheet.y + 150 * perPoint);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Text field: Text 1' }).focus();

  await page.keyboard.press('ControlOrMeta+c');
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain('livedoc.pdf-content');
  await (await officeMenuItem(page, ['Edit', 'Paste'])).click();
  const pasted = page.getByRole('button', { name: 'Text field: Text 2' });
  await expect(pasted).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({
    path: test.info().outputPath('pdf-field-pasted.png'),
    animations: 'disabled',
  });

  // Text 1 at [72 620 216 642] in page space; Text 2 10 points right and 10 down.
  const written = (await downloadedPdf(page)).toString('latin1');
  const rects = [...written.matchAll(/\/Rect\s*\[([^\]]+)\]/g)].map(([, numbers]) =>
    numbers!
      .trim()
      .split(/\s+/)
      .map((n) => Math.round(Number(n)))
      .join(' '),
  );
  expect(rects).toContain('82 610 226 632');
  expect(written).toContain('(Text 2)');
  expectNoPageErrors(pageErrors);
});

// Tab order (building-fields.md "Tab order and calculation order"): Text 1 stands right of Text 2 on one row, so by
// rows Text 2 reads first; Show tab order numbers them; the download says `/Tabs /R`.
test('a page’s tab order is set and shown', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Tabs.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  await chooseEditing(page);

  const sheet = (await first.boundingBox())!;
  const perPoint = sheet.width / 612;
  await (await officeMenuItem(page, ['Insert', 'Field', 'Text field'])).click();
  await page.mouse.click(sheet.x + 320 * perPoint, sheet.y + 150 * perPoint);
  await page.keyboard.press('Escape');
  await (await officeMenuItem(page, ['Insert', 'Field', 'Text field'])).click();
  await page.mouse.click(sheet.x + 72 * perPoint, sheet.y + 150 * perPoint);
  await page.keyboard.press('Escape');

  await (await officeMenuItem(page, ['Format', 'Tab order', 'Order by rows'])).click();
  await (await officeMenuItem(page, ['Format', 'Tab order', 'Show tab order'])).click();
  const numberOf = (name: string) =>
    page
      .getByRole('button', { name: `Text field: ${name}` })
      .locator('[data-pdf-tab-number]')
      .getAttribute('data-pdf-tab-number');
  await expect.poll(() => numberOf('Text 2')).toBe('1');
  await expect.poll(() => numberOf('Text 1')).toBe('2');
  await page.screenshot({
    path: test.info().outputPath('pdf-field-tab-order.png'),
    animations: 'disabled',
  });

  const written = (await downloadedPdf(page)).toString('latin1');
  expect(written).toMatch(/\/Tabs\s*\/R/);

  // By hand: the Fields panel moves Text 2 down, after Text 1.
  await page
    .getByRole('toolbar', { name: 'Panels' })
    .getByRole('button', { name: 'Fields' })
    .click();
  await page.getByRole('button', { name: 'Move Text 2 down' }).click();
  await expect.poll(() => numberOf('Text 1')).toBe('1');
  await expect.poll(() => numberOf('Text 2')).toBe('2');
  await expect(page.getByRole('button', { name: 'Move Text 1 up' })).toBeDisabled();
  await page.screenshot({
    path: test.info().outputPath('pdf-field-tab-order-by-hand.png'),
    animations: 'disabled',
  });
  expect((await downloadedPdf(page)).toString('latin1')).not.toMatch(/\/Tabs\s*\/R/);
  expectNoPageErrors(pageErrors);
});

// The calculation order (building-fields.md "Tab order and calculation order"): Text 2 sums Text 3, which sums Text 1,
// built in that order, so Text 2 reads a field calculated later and is flagged; More ▸ Calculation order moves Text 3
// up, the flag goes, and Text 2 follows the value filled; the download carries the order.
test('the calculation order is listed and set', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Order.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  await chooseEditing(page);

  const sheet = (await first.boundingBox())!;
  const perPoint = sheet.width / 612;
  // Side by side on one row, clear of the page and zoom bar.
  for (const [at, left] of [72, 250, 430].entries()) {
    await (await officeMenuItem(page, ['Insert', 'Field', 'Text field'])).click();
    await page.mouse.click(sheet.x + left * perPoint, sheet.y + 300 * perPoint);
    await expect(page.getByRole('button', { name: `Text field: Text ${at + 1}` })).toBeVisible();
    await page.keyboard.press('Escape');
  }
  const panel = page.getByRole('complementary', { name: 'Field' });
  const sums = async (field: string, of: string) => {
    await page.getByRole('button', { name: `Text field: ${field}` }).dblclick();
    await panel.getByRole('tab', { name: 'Calculate' }).click();
    await panel.getByLabel('Calculation').selectOption('SUM');
    await panel.getByLabel(of, { exact: true }).check();
  };
  await sums('Text 2', 'Text 3');
  await sums('Text 3', 'Text 1');

  await page
    .getByRole('toolbar', { name: 'Panels' })
    .getByRole('button', { name: 'Fields' })
    .click();
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menuitem', { name: /Calculation order/ }).click();
  const order = page.getByRole('list', { name: 'Calculation order' });
  await expect(order.getByRole('listitem')).toHaveCount(2);
  await expect(order.getByText("Reads 'Text 3', calculated later.")).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('pdf-field-calculation-order.png'),
    animations: 'disabled',
  });
  await page.getByRole('button', { name: 'Move Text 3 up' }).click();
  await expect(order.getByText("Reads 'Text 3', calculated later.")).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Move Text 3 up' })).toBeDisabled();
  await page.screenshot({
    path: test.info().outputPath('pdf-field-calculation-order-set.png'),
    animations: 'disabled',
  });

  await chooseMode(page, 'Reviewing');
  const amount = page.getByRole('textbox', { name: 'Text 1', exact: true });
  await amount.click();
  await amount.fill('5');
  await amount.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Text 2', exact: true })).toHaveValue('5');

  const written = (await downloadedPdf(page)).toString('latin1');
  expect(written).toMatch(/\/CO \[/);
  expectNoPageErrors(pageErrors);
});

// Detect fields (building-fields.md "Detecting fields"): a flat form's blanks proposed in the Fields panel and shown on
// the page; one unticked, one renamed; Add fields makes the rest, and the download carries them.
test('fields are detected on a flat form and added', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Flat.pdf', flatFormPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  await (await officeMenuItem(page, ['Tools', 'Prepare fields'])).click();

  await page
    .getByRole('toolbar', { name: 'Panels' })
    .getByRole('button', { name: 'Fields' })
    .click();
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menuitem', { name: /Detect fields/ }).click();
  const list = page.getByRole('list', { name: 'Detected fields' });
  await expect(list.getByRole('listitem')).toHaveCount(5);
  await expect(page.locator('[data-pdf-proposed-box="Ref"]')).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('pdf-fields-detected.png'),
    animations: 'disabled',
  });
  await page.getByRole('checkbox', { name: 'Make Tick box 2' }).uncheck();
  await page.locator('[data-pdf-proposal] input[type="text"][value="Name"]').fill('Full name');
  await page.getByRole('button', { name: 'Add 4 fields' }).click();

  await expect(page.getByRole('button', { name: 'Text field: Full name' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tick box: Ref' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'All fields' })).toBeVisible();
  const written = (await downloadedPdf(page)).toString('latin1');
  expect(written).toContain('(Full name)');
  expect(written).toContain('(Ref)');
  expect(written).not.toContain('(Tick box 2)');
  expectNoPageErrors(pageErrors);
});

// Radio groups from circles (building-fields.md "Detecting fields"): a row and a column of circles proposed as two
// radio groups, each button standing for the words on its right, and a circle alone; Add fields makes them.
test('radio groups are detected from circles and added', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Radios.pdf', radioFormPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  await (await officeMenuItem(page, ['Tools', 'Prepare fields'])).click();

  await page
    .getByRole('toolbar', { name: 'Panels' })
    .getByRole('button', { name: 'Fields' })
    .click();
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menuitem', { name: /Detect fields/ }).click();
  const list = page.getByRole('list', { name: 'Detected fields' });
  await expect(list.getByRole('listitem')).toHaveCount(6);
  await expect(list.getByText('Stands for M')).toBeVisible();
  await expect(list.getByText('Stands for Cash')).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('pdf-radios-detected.png'),
    animations: 'disabled',
  });
  await page.getByRole('button', { name: 'Add 6 fields' }).click();

  await expect(page.getByRole('button', { name: 'Radio button: Size' })).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Radio button: Pay by' })).toHaveCount(2);
  const written = (await downloadedPdf(page)).toString('latin1');
  expect(written).toContain('/T (Size)');
  expect(written).toContain('/T (Pay by)');
  expect(written).toMatch(/\/Cash\b/);
  expectNoPageErrors(pageErrors);
});

// Preview (building-fields.md "The field tools": Preview): P shows the page as it fills, no dashed box, the field built
// filled by a press; Preview fields again shows building as it was, and the value is kept.
test('fields are previewed while building', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Preview.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  await chooseEditing(page);

  const sheet = (await first.boundingBox())!;
  const perPoint = sheet.width / 612;
  await (await officeMenuItem(page, ['Insert', 'Field', 'Text field'])).click();
  await page.mouse.click(sheet.x + 72 * perPoint, sheet.y + 300 * perPoint);
  const box = page.getByRole('button', { name: 'Text field: Text 1' });
  await expect(box).toBeVisible();
  await page.keyboard.press('Escape');

  // The field just made holds the focus: P reaches the surface.
  await page.keyboard.press('p');
  await expect(box).toHaveCount(0);
  const field = page.getByRole('textbox', { name: 'Text 1', exact: true });
  await field.click();
  await field.fill('Ada');
  await field.press('Enter');
  await page.screenshot({
    path: test.info().outputPath('pdf-field-preview.png'),
    animations: 'disabled',
  });
  await (await officeMenuItem(page, ['Tools', 'Preview fields'])).click();
  await expect(box).toBeVisible();
  await expect(field).toHaveCount(0);
  // Previewed again, the value filled is kept.
  await (await officeMenuItem(page, ['Tools', 'Preview fields'])).click();
  await expect(field).toHaveValue('Ada');
  expectNoPageErrors(pageErrors);
});
