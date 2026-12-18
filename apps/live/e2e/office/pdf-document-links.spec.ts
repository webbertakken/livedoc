import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileLinksOf, linksPdf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import {
  chooseEditing,
  chooseMode,
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';
import { officeMenuItem } from './office-menus';

// Links added in Editing (docs/specs/035-pdf-documents/objects.md "Links": The Link tool, A link LiveDoc added, "In
// the file"): the Link tool draws a rectangle and the link editor sends it to a page; the link is followed in Viewing;
// pressed with the tool, it is sent to an address, written into the downloaded file; applied empty, it is removed.

/** The addresses a file's links open, as poppler lists them. */
function urlsOf(bytes: Uint8Array): string {
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-links-')), 'linked.pdf');
  writeFileSync(file, bytes);
  return execFileSync('pdfinfo', ['-url', file], { encoding: 'utf8' });
}

test('a link is drawn to a page, followed, sent to an address in the file, and removed', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Links.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);

  // The toolbar's Link takes the tool in hand; a drag on page one draws a rectangle and opens the link editor.
  await chooseEditing(page);
  const tool = page.getByRole('button', { name: 'Link', exact: true });
  await tool.click();
  await expect(tool).toHaveAttribute('aria-pressed', 'true');
  const sheet = (await first.boundingBox())!;
  const perPoint = sheet.width / 612;
  const from = { x: sheet.x + 72 * perPoint, y: sheet.y + 300 * perPoint };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 200 * perPoint, from.y + 30 * perPoint, { steps: 6 });
  await page.mouse.up();
  const editor = page.getByRole('form', { name: 'Link' });
  await expect(editor).toBeVisible();

  // Typing 2 offers Page 2 under Pages; taking it and applying adds the link, outlined for editing.
  const field = editor.getByRole('combobox', { name: 'Link' });
  await field.fill('2');
  await expect(editor.getByRole('option', { name: 'Page 2' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-link-editor.png') });
  await field.press('Enter');
  await expect(field).toHaveValue('#page=2');
  await field.press('Enter');
  await expect(editor).toHaveCount(0);
  const edit = first.getByRole('button', { name: 'Edit link to page 2' });
  await expect(edit).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-link-added.png') });

  // A drag moves it 100 points up the page, opening no editor; its corner handle then widens it.
  const placed = (await edit.boundingBox())!;
  await page.mouse.move(placed.x + 20, placed.y + 10);
  await page.mouse.down();
  await page.mouse.move(placed.x + 20, placed.y + 10 - 100 * perPoint, { steps: 6 });
  await page.mouse.up();
  await expect(editor).toHaveCount(0);
  await expect
    .poll(async () => (await edit.boundingBox())!.y)
    .toBeCloseTo(placed.y - 100 * perPoint, 0);
  const corner = first.locator('[data-pdf-link-handle="se"]');
  const grip = (await corner.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2 + 60 * perPoint, grip.y + grip.height / 2, {
    steps: 6,
  });
  await page.mouse.up();
  await expect
    .poll(async () => (await edit.boundingBox())!.width)
    .toBeCloseTo(placed.width + 60 * perPoint, 0);
  await page.screenshot({ path: test.info().outputPath('pdf-link-resized.png') });

  // Put down, in Viewing, the link is followed as the file's own: page two comes into view.
  await page.keyboard.press('Escape');
  await expect(tool).toHaveAttribute('aria-pressed', 'false');
  await chooseMode(page, 'Viewing');
  const pageField = page
    .getByRole('group', { name: 'Page and zoom' })
    .getByRole('textbox', { name: 'Page' });
  await first.getByRole('button', { name: 'Link to page 2' }).click();
  await expect(pageField).toHaveValue('2');

  // Pressed with the tool, the link is sent to an address; the downloaded file holds it as a link of its own.
  await page.keyboard.press('Alt+ArrowLeft');
  await expect(pageField).toHaveValue('1');
  await chooseEditing(page);
  await tool.click();
  await edit.click();
  await expect(field).toHaveValue('#page=2');
  await field.fill('example.com/linked');
  await field.press('Enter');
  await expect(
    first.getByRole('button', { name: 'Edit link to https://example.com/linked' }),
  ).toBeVisible();
  expect(urlsOf(await downloadedPdf(page))).toContain('https://example.com/linked');

  // Applied with Link empty, it is removed from the page and the file.
  await first.getByRole('button', { name: 'Edit link to https://example.com/linked' }).click();
  await field.fill('');
  await field.press('Enter');
  await expect(first.locator('[data-pdf-added-link]')).toHaveCount(0);
  expect(urlsOf(await downloadedPdf(page))).not.toContain('https://example.com/linked');
  expectNoPageErrors(pageErrors);
});

// A link of the file (objects.md "Links": a link of the file, Edit): pressed with the Link tool, it is sent to a page,
// written as one LiveDoc added in its place; Edit > Remove all links, asked first, takes every link out of the file.
test('a link of the file is sent to a page, and Remove all links takes every link out', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'File links.pdf', linksPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  expect(urlsOf(await downloadedPdf(page))).toContain('https://example.com/a');

  // With the tool in hand, the file's address link opens the editor holding its address; a page sends it there.
  await chooseEditing(page);
  await page.getByRole('button', { name: 'Link', exact: true }).click();
  await first.getByRole('button', { name: 'Edit link to https://example.com/a' }).click();
  const field = page.getByRole('form', { name: 'Link' }).getByRole('combobox', { name: 'Link' });
  await expect(field).toHaveValue('https://example.com/a');
  await field.fill('#page=2');
  await field.press('Enter');
  await expect(
    first.getByRole('button', { name: 'Edit link to https://example.com/a' }),
  ).toHaveCount(0);
  await expect(first.getByRole('button', { name: 'Edit link to page 2' })).toHaveCount(2);
  await page.screenshot({ path: test.info().outputPath('pdf-file-link-retargeted.png') });
  expect(urlsOf(await downloadedPdf(page))).not.toContain('https://example.com/a');

  // Edit > Remove all links asks first, then takes out the file's links and the one added.
  await (await officeMenuItem(page, ['Edit', 'Remove all links'])).click();
  const asked = page.getByRole('dialog', { name: 'Remove all links' });
  await expect(asked).toContainText('Remove all 5 links from this PDF?');
  // Its fade-in finished, so the picture shows the dialog as a person reads it.
  await asked.evaluate((element) =>
    Promise.all(element.ownerDocument.getAnimations().map((animation) => animation.finished)),
  );
  await page.screenshot({ path: test.info().outputPath('pdf-remove-all-links.png') });
  await asked.getByRole('button', { name: 'Remove all' }).click();
  await expect(first.getByRole('button', { name: /^Edit link/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await chooseMode(page, 'Viewing');
  await expect(first.getByRole('button', { name: /^Link to/ })).toHaveCount(0);
  expect(urlsOf(await downloadedPdf(page))).not.toContain('example.com');
  expectNoPageErrors(pageErrors);
});

// A link's look and lock (objects.md "Links": Look, Link properties, Locked, Drawn): Format > Link properties makes it
// visible, thick and dashed, drawn over the page in every mode; Format > Lock locks it, so it is no longer moved or
// opened; the downloaded file holds its border, colour and Locked flag.
test('a link is made visible and locked, drawn in every mode and written so', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Link look.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);

  // A press of the Link tool draws a link, sent to an address.
  await chooseEditing(page);
  await page.getByRole('button', { name: 'Link', exact: true }).click();
  const sheet = (await first.boundingBox())!;
  const perPoint = sheet.width / 612;
  await page.mouse.click(sheet.x + 72 * perPoint, sheet.y + 300 * perPoint);
  const editor = page.getByRole('form', { name: 'Link' });
  const field = editor.getByRole('combobox', { name: 'Link' });
  await field.fill('example.com/look');
  await field.press('Enter');
  await expect(editor).toHaveCount(0);
  const edit = first.getByRole('button', { name: 'Edit link to https://example.com/look' });

  // Pressed, it is selected; Format > Link properties reads it, invisible until made visible, thick and dashed.
  await edit.click();
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  await (await officeMenuItem(page, ['Format', 'Link properties'])).click();
  const panel = page.locator('[data-pdf-link-properties]');
  await expect(panel).toContainText('https://example.com/look');
  await expect(first.locator('[data-pdf-link-look]')).toHaveCount(0);
  await panel.getByRole('combobox', { name: 'Rectangle' }).selectOption('visible');
  await panel.getByRole('combobox', { name: 'Line width' }).selectOption('thick');
  await panel.getByRole('combobox', { name: 'Line style' }).selectOption('dashed');
  const look = first.locator('[data-pdf-link-look="rectangle"]');
  await expect(look).toHaveAttribute('stroke-dasharray', '3 3');
  await expect(look).toHaveAttribute('stroke-width', '3');
  await page.screenshot({ path: test.info().outputPath('pdf-link-look.png') });

  // Format > Lock locks it: named so, a drag moves nothing and a press opens no editor.
  await (await officeMenuItem(page, ['Format', 'Lock'])).click();
  const locked = first.getByRole('button', { name: 'Link to https://example.com/look, locked' });
  await expect(locked).toBeVisible();
  await expect(panel.getByRole('checkbox', { name: 'Locked' })).toBeChecked();
  await expect(panel.getByRole('combobox', { name: 'Line width' })).toBeDisabled();
  const before = (await locked.boundingBox())!;
  await page.mouse.move(before.x + 20, before.y + 8);
  await page.mouse.down();
  await page.mouse.move(before.x + 20, before.y + 8 - 80 * perPoint, { steps: 6 });
  await page.mouse.up();
  await locked.click();
  await expect(editor).toHaveCount(0);
  expect((await locked.boundingBox())!.y).toBeCloseTo(before.y, 0);
  await page.screenshot({ path: test.info().outputPath('pdf-link-locked.png') });

  // The download holds its dashed 3-point black border and its lock; in Viewing it is still drawn.
  expect(await fileLinksOf(await downloadedPdf(page))).toEqual([
    { width: 3, style: 'D', colour: [0, 0, 0], locked: true },
  ]);
  await page.keyboard.press('Escape');
  await chooseMode(page, 'Viewing');
  await expect(first.locator('[data-pdf-link-look="rectangle"]')).toBeVisible();
  expectNoPageErrors(pageErrors);
});
