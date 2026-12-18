import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { placesPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import {
  chooseEditing,
  chooseMode,
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// Named places (docs/specs/035-pdf-documents/objects.md "Named places", "In the file"): the Outline panel's Places tab
// lists the file's places and goes to one; in Editing a place is added at the view, renamed (a taken name refused)
// and deleted; the link editor offers places; the downloaded file holds the places as they stand, and the file's link
// to a place deleted says so.

/** The named places a file holds, as poppler lists them. */
function destsOf(bytes: Uint8Array): string {
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-places-')), 'places.pdf');
  writeFileSync(file, bytes);
  return execFileSync('pdfinfo', ['-dests', file], { encoding: 'utf8' });
}

const pageField = (page: Page) =>
  page.getByRole('group', { name: 'Page and zoom' }).getByRole('textbox', { name: 'Page' });

test('named places are listed, gone to, added, renamed, deleted and written into the file', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Places.pdf', placesPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);

  // The Outline panel opens on Bookmarks; Places lists the file's places by page, then by name.
  await page
    .getByRole('toolbar', { name: 'Panels' })
    .getByRole('button', { name: 'Outline' })
    .click();
  await expect(page.getByRole('tab', { name: 'Bookmarks' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.getByRole('tab', { name: 'Places' }).click();
  const places = page.getByRole('listbox', { name: 'Places' });
  await expect
    .poll(() =>
      places
        .getByRole('option')
        .evaluateAll((options) => options.map((option) => option.getAttribute('aria-label'))),
    )
    .toEqual(['intro, Page 1', 'shared, Page 1', 'appendix, Page 2', 'old, Page 2']);
  await page.screenshot({ path: test.info().outputPath('pdf-places-dark.png') });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.screenshot({ path: test.info().outputPath('pdf-places-light.png') });
  await page.emulateMedia({ colorScheme: 'dark' });

  // A press goes to the place's page.
  await places.getByRole('option', { name: /^appendix/ }).click();
  await expect(pageField(page)).toHaveValue('2');

  // In Editing, Add place puts one at the view and opens its name, selected, to rename at once.
  await chooseEditing(page);
  await page.getByRole('button', { name: 'Add place' }).click();
  const name = page.getByRole('textbox', { name: 'Place name' });
  await expect(name).toBeFocused();
  await expect(name).toHaveValue('Place 1');
  await name.fill('Summary');
  await name.press('Enter');
  await expect(places.getByRole('option', { name: 'Summary, Page 2' })).toBeVisible();

  // F2 renames; a name another place has is refused under the field, which stays open; Escape puts it back.
  const intro = places.getByRole('option', { name: /^intro/ });
  await intro.focus();
  await page.keyboard.press('F2');
  await name.fill('appendix');
  await name.press('Enter');
  await expect(places.getByRole('alert')).toHaveText('Another place has this name.');
  await page.screenshot({ path: test.info().outputPath('pdf-place-refused.png') });
  await name.press('Escape');
  await expect(name).toHaveCount(0);

  // Delete deletes the place focused, asking nothing.
  await places.getByRole('option', { name: /^old/ }).focus();
  await page.keyboard.press('Delete');
  await expect(places.getByRole('option', { name: /^old/ })).toHaveCount(0);

  // Back on page one, the link editor offers the places after the pages; the link holds the place.
  await places.getByRole('option', { name: 'intro, Page 1' }).click();
  await expect(pageField(page)).toHaveValue('1');
  await page.getByRole('button', { name: 'Link', exact: true }).click();
  const sheet = (await first.boundingBox())!;
  const perPoint = sheet.width / 612;
  const from = { x: sheet.x + 300 * perPoint, y: sheet.y + 300 * perPoint };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 150 * perPoint, from.y + 30 * perPoint, { steps: 6 });
  await page.mouse.up();
  const editor = page.getByRole('form', { name: 'Link' });
  const field = editor.getByRole('combobox', { name: 'Link' });
  await field.fill('Sum');
  await expect(editor.getByRole('option', { name: 'Summary' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-link-to-place.png') });
  await field.press('Enter');
  await expect(field).toHaveValue('#nameddest=Summary');
  await field.press('Enter');
  await expect(editor).toHaveCount(0);
  await expect(first.locator('[data-pdf-added-link]')).toHaveCount(1);
  await page.keyboard.press('Escape');

  // The downloaded file holds the places as they stand: the one added, the file's, not the one deleted.
  const dests = destsOf(await downloadedPdf(page));
  expect(dests).toContain('"Summary"');
  expect(dests).toContain('"intro"');
  expect(dests).not.toContain('"old"');

  // In Viewing, the file's link to the place deleted says so and goes nowhere.
  await chooseMode(page, 'Viewing');
  await first.getByRole('button', { name: 'Link to a place no longer in this PDF' }).click();
  const said = page.getByRole('dialog', { name: 'Link' });
  await expect(said).toContainText('This place is no longer in this PDF.');
  expectNoPageErrors(pageErrors);
});
