import { propertiesOf, textPdf, wantingPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// File > Properties (docs/specs/035-pdf-documents/document-tools.md "Description"): read by everyone, every field read
// only outside Editing; an Editor in Editing changes the title and keywords and adds a custom property, applied as one
// undo step and said politely; the downloaded file says so of itself; undone, the file's own again.

test('File > Properties shows the file, and an Editor’s changes leave in the file', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Report.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  // Outside Editing, everything reads and nothing changes.
  await (await officeMenuItem(page, ['File', 'Properties'])).click();
  const dialog = page.getByRole('dialog', { name: 'Properties' });
  await expect(dialog.getByRole('textbox', { name: 'Title', exact: true })).toHaveAttribute(
    'readonly',
    '',
  );
  await expect(dialog.getByText('215.9 × 279.4 mm (Letter)')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Apply' })).toHaveCount(0);
  // "Fonts": read as its tab is chosen; the file's one font, not embedded.
  await dialog.getByRole('tab', { name: 'Fonts' }).click();
  await expect(
    dialog.getByRole('tabpanel', { name: 'Fonts' }).getByRole('row', { name: /Helvetica/ }),
  ).toContainText('Not embedded');
  // "Size": the file's bytes by part; Page content holds the two pages.
  await dialog.getByRole('tab', { name: 'Size' }).click();
  await expect(
    dialog.getByRole('tabpanel', { name: 'Size' }).getByRole('row', { name: /Page content/ }),
  ).toContainText('%');
  await dialog.getByRole('tab', { name: 'Description' }).click();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  await chooseEditing(page);
  await (await officeMenuItem(page, ['File', 'Properties'])).click();
  const title = dialog.getByRole('textbox', { name: 'Title', exact: true });
  const before = await title.inputValue();
  await title.fill('Quarterly report');
  await dialog.getByRole('textbox', { name: 'Keywords' }).fill('finance, Q4');
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Client');
  await dialog.getByRole('textbox', { name: 'Value' }).fill('Acme');
  await dialog.getByRole('textbox', { name: 'Name' }).press('Enter');
  await expect(dialog.getByRole('textbox', { name: 'Client' })).toHaveValue('Acme');
  await page.screenshot({
    path: test.info().outputPath('pdf-properties-dialog.png'),
    animations: 'disabled',
  });
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('[data-pdf-properties-said]')).toHaveText('Properties changed.');

  await (await officeMenuItem(page, ['File', 'Properties'])).click();
  await expect(title).toHaveValue('Quarterly report');
  await page.keyboard.press('Escape');

  const written = await propertiesOf(new Uint8Array(await downloadedPdf(page)));
  expect(written.standard).toMatchObject({ title: 'Quarterly report', keywords: 'finance, Q4' });
  expect(written.custom).toEqual([{ name: 'Client', value: 'Acme' }]);
  expect(written.xmp).toBe('read');

  // One undo step takes them all back.
  await (await officeMenuItem(page, ['Edit', 'Undo'])).click();
  await (await officeMenuItem(page, ['File', 'Properties'])).click();
  await expect(title).toHaveValue(before);
  await expect(dialog.getByText('No custom properties.')).toBeVisible();
  expectNoPageErrors(pageErrors);
});

// Properties > Security ("Security"): everyone reads what a file wanted that LiveDoc never performs, each kind with how
// many times, and how many scripts it carries; none of it run.
test('File > Properties > Security lists what a file wanted, none of it run', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Wanting.pdf', wantingPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  await (await officeMenuItem(page, ['File', 'Properties'])).click();
  const dialog = page.getByRole('dialog', { name: 'Properties' });
  await dialog.getByRole('tab', { name: 'Security' }).click();
  const security = dialog.getByRole('tabpanel', { name: 'Security' });
  await expect(security).toContainText('3 scripts, none run.');
  await expect(security.getByRole('listitem')).toHaveText([
    'This file wanted to start a program (once)',
    'This file wanted to send form data (once)',
    'This file wanted to run a script (3 times)',
    'This file wanted to play media (once)',
    'This file wanted to change which layers show (once)',
    'This file wanted to show or hide fields (once)',
    'This file wanted to run a reader’s command (once)',
  ]);
  await page.screenshot({
    path: test.info().outputPath('pdf-properties-security.png'),
    animations: 'disabled',
  });
  expectNoPageErrors(pageErrors);
});
