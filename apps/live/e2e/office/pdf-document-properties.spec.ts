import { propertiesOf, textPdf, wantingPdf, xmpPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { chooseEditing, downloadedPdf, dropPdf, pageOneDrawn } from './pdf-document-pages';

// File > Properties (docs/specs/035-pdf-documents/document-tools.md "Description"): read by everyone, every field read
// only outside Editing; an Editor in Editing changes the title and keywords and adds a custom property, applied as one
// undo step and said politely; the downloaded file says so of itself; undone, the file's own again.

test('File > Properties shows the file, and an Editor’s changes leave in the file', async ({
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

  // Outside Editing, everything reads and nothing changes.
  await (await officeMenuItem(page, ['File', 'Properties'])).click();
  const dialog = page.getByRole('dialog', { name: 'Properties' });
  await expect(dialog.getByRole('textbox', { name: 'Title', exact: true })).toHaveAttribute(
    'readonly',
    '',
  );
  await expect(dialog.getByText('215.9 × 279.4 mm (Letter)')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Apply' })).toHaveCount(0);
  // "Additional metadata": read as it is opened; this file holds no XMP.
  await dialog.getByText('Additional metadata').click();
  await expect(dialog.getByText('This PDF has no XMP metadata.')).toBeVisible();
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

  // keyboard-shortcuts.md "Reading": ⌘D opens Properties too, never the browser's bookmark.
  await chooseEditing(page);
  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('ControlOrMeta+d');
  await expect(dialog).toBeVisible();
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

// Properties > Description > Additional metadata ("Additional metadata"): the file's XMP as a read-only tree, a branch
// a schema, an Alt's items by language, a history's events as structures; read by everyone.
test('File > Properties shows the file’s XMP metadata as a tree', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Lease.pdf', xmpPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  await (await officeMenuItem(page, ['File', 'Properties'])).click();
  const dialog = page.getByRole('dialog', { name: 'Properties' });
  await dialog.getByText('Additional metadata').click();
  const tree = dialog.locator('[data-pdf-properties-xmp-tree]');
  await tree.getByText('dc (http://purl.org/dc/elements/1.1/)').click();
  await tree.getByText('dc:title', { exact: true }).click();
  await expect(tree.getByText('[fr] Bail')).toBeVisible();
  await tree.getByText(/^xmpMM \(/).click();
  await tree.getByText('xmpMM:History').click();
  await tree.locator('summary', { hasText: '[2]' }).click();
  await expect(tree.getByText('stEvt:when 2026-02-03')).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('pdf-properties-xmp.png'),
    animations: 'disabled',
  });
  expectNoPageErrors(pageErrors);
});

// Properties > Description > Initial view ("Initial view"): an Editor in Editing sets the page, zoom and bookmarks
// panel, written into the downloaded file; LiveDoc honours the page and zoom as the PDF opens afresh.
test('File > Properties sets the initial view, which LiveDoc opens at', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Pages.pdf', await textPdf(3));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  await chooseEditing(page);
  await (await officeMenuItem(page, ['File', 'Properties'])).click();
  const dialog = page.getByRole('dialog', { name: 'Properties' });
  const initial = dialog.getByRole('region', { name: 'Initial view' });
  await initial.getByRole('spinbutton', { name: 'Page' }).fill('2');
  await initial.getByRole('combobox', { name: 'Zoom' }).selectOption({ label: '50%' });
  await initial.getByRole('checkbox', { name: 'Show the bookmarks panel' }).check();
  await initial.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: test.info().outputPath('pdf-properties-initial-view.png'),
    animations: 'disabled',
  });
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(dialog).toHaveCount(0);

  const written = await propertiesOf(new Uint8Array(await downloadedPdf(page)));
  expect(written.initialView).toMatchObject({ zoom: 0.5, display: 'default', panel: true });

  // A reload opens afresh: at page 2's top, at 50%.
  await page.reload();
  await pageOneDrawn(page);
  const bar = page.getByRole('group', { name: 'Page and zoom' });
  await expect(bar.getByRole('textbox', { name: 'Page' })).toHaveValue('2');
  await expect(bar.getByRole('combobox', { name: 'Zoom' })).toHaveValue('50%');
  expectNoPageErrors(pageErrors);
});
