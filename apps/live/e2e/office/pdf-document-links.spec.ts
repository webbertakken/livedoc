import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import {
  chooseEditing,
  chooseMode,
  downloadedPdf,
  dropPdf,
  PAGE_ONE,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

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
