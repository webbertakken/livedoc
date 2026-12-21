import type { Page } from '@playwright/test';
import { pageTextsOf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  chooseMode,
  downloadedPdf,
  dragAcrossFirstLine,
  dropPdf,
  PAGE_ONE,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// Mark for redaction (docs/specs/035-pdf-documents/redaction-and-protection.md "Marking", "A redaction mark"): with the
// tool in hand in Editing, a drag across text marks that text and a drag begun on no text marks an area; each is drawn
// outlined, hovered as it will look applied, and baked as the standard's `Redact`, nothing yet removed.

test('Mark for redaction marks text and an area, outlined, hovered as applied, and baked as Redact', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Lease.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  const redactions = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="redaction"]`);

  await chooseEditing(page);
  await (await officeMenuItem(page, ['Tools', 'Redact', 'Mark for redaction'])).click();
  await expect(page.locator('[data-pdf-tool]')).toHaveAttribute('data-pdf-tool', 'redaction');

  await dragAcrossFirstLine(page, first, { from: 2, to: 120 });
  await expect(redactions).toHaveCount(1);

  const box = (await first.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.35, { steps: 6 });
  await expect(page.locator(`${PAGE_ONE} [data-pdf-redaction-area]`)).toBeVisible();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.4, { steps: 6 });
  await page.mouse.up();
  await expect(redactions).toHaveCount(2);

  // Hovered, the area shows as it will look applied.
  await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.35);
  await expect(page.locator(`${PAGE_ONE} [data-pdf-redaction-applied]`)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-redaction-hovered-dark.png') });
  await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.2);
  await expect(page.locator(`${PAGE_ONE} [data-pdf-redaction-applied]`)).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('pdf-redaction-marked-dark.png') });

  // Selected, its look when applied changes in Properties: overlay words, and their alignment.
  await page.locator('[data-pdf-pages]').first().focus();
  await page.keyboard.press('v');
  await page.mouse.click(box.x + box.width * 0.45, box.y + box.height * 0.35);
  await (await officeMenuItem(page, ['Format', 'Properties'])).click();
  const look = page.locator('[data-pdf-redaction-look]');
  await expect(look.getByRole('heading', { name: 'When applied' })).toBeVisible();
  await look.getByLabel('Overlay text').fill('Exemption 6');
  await look.getByLabel('Overlay text').press('Enter');
  await look.getByLabel('Align').selectOption('left');
  await expect(look.getByLabel('Font')).toHaveValue('Helvetica');
  // The panel moves the page: hovered where the area is now.
  const moved = (await first.boundingBox())!;
  await page.mouse.move(moved.x + moved.width * 0.45, moved.y + moved.height * 0.35);
  await expect(page.locator(`${PAGE_ONE} [data-pdf-redaction-applied]`)).toContainText(
    'Exemption 6',
  );
  await page.screenshot({ path: test.info().outputPath('pdf-redaction-look-dark.png') });

  const baked = (await downloadedPdf(page)).toString('latin1');
  expect(baked.match(/\/Subtype\s*\/Redact/g)).toHaveLength(2);
  expect(baked).toContain('/QuadPoints');
  expect(baked).toContain('/OverlayText (Exemption 6)');
  expect(baked).toMatch(/\/Q\s*0/);

  // Back in Reviewing the marks still show, and the tool is put down.
  await chooseMode(page, 'Reviewing');
  await expect(redactions).toHaveCount(2);
  await expect(page.locator('[data-pdf-tool]')).toHaveAttribute('data-pdf-tool', 'select');
  expectNoPageErrors(pageErrors);
});

// Mark pages… ("A redaction mark"): the pages chosen, each marked as shown with the text under it, in one step of undo;
// listed under Redactions in the comments panel.
test('Mark pages marks each page chosen whole, one step of undo', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Minutes.pdf', await textPdf(3));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  const on = (n: number) => page.locator(`[data-pdf-page="${n}"] [data-pdf-mark-kind="redaction"]`);

  await chooseEditing(page);
  await (await officeMenuItem(page, ['Tools', 'Redact', 'Mark pages…'])).click();
  const dialog = page.getByRole('dialog', { name: 'Mark pages for redaction' });
  await expect(dialog.getByRole('radio', { name: 'Current page' })).toBeChecked();
  await dialog.getByRole('textbox', { name: 'Pages to mark' }).fill('1, 3');
  await page.screenshot({ path: test.info().outputPath('pdf-redaction-mark-pages-dark.png') });
  await dialog.getByRole('button', { name: 'Mark' }).click();
  await expect(dialog).toBeHidden();
  await expect(on(1)).toHaveCount(1);
  await page.screenshot({ path: test.info().outputPath('pdf-redaction-pages-marked-dark.png') });
  // A page's marks are drawn once it is near the view.
  await page.locator('[data-pdf-page="3"]').scrollIntoViewIfNeeded();
  await expect(on(3)).toHaveCount(1);
  await expect(on(2)).toHaveCount(0);

  // The Redactions list heads the comments panel: folded with its count, a row per page, going to its mark.
  await page.locator('[data-pdf-pages]').first().focus();
  await page.keyboard.press('Control+Alt+Shift+KeyA');
  const panel = page.getByRole('complementary', { name: 'Comments' });
  const list = panel.locator('[data-pdf-redactions]');
  await expect(list.locator('summary')).toHaveText(/Redactions\s*2/);
  await list.locator('summary').click();
  await expect(list.getByRole('button', { name: /^Page 3: / })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-redactions-list-dark.png') });
  await list.getByRole('button', { name: /^Page 1: / }).click();
  await expect(page.locator(`${PAGE_ONE} [data-pdf-mark-outline]`)).toHaveCount(1);
  await page.locator('[data-pdf-pages]').first().focus();

  await page.keyboard.press('ControlOrMeta+z');
  await expect(on(1)).toHaveCount(0);
  await expect(on(3)).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});

// Find text to redact ("Finding text to redact"): words searched on every page, the results ticked and marked at once,
// read as Marked when searched again, baked as the standard's Redact.
test('Find text to redact marks every result ticked', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Report.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  await chooseEditing(page);
  await (await officeMenuItem(page, ['Tools', 'Redact', 'Find text to redact'])).click();
  const panel = page.getByRole('complementary', { name: 'Find text to redact' });
  await panel.getByLabel('Words to redact').fill('fox');
  await panel.getByRole('checkbox', { name: 'Whole words' }).check();
  await panel.getByRole('button', { name: 'Search' }).click();
  await expect(panel.getByRole('status')).toHaveText('2 results');
  await expect(panel.getByRole('region', { name: 'Page 2' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-redact-find-dark.png') });

  await panel.getByRole('button', { name: 'Mark 2' }).click();
  await expect(panel.getByText('Marked')).toHaveCount(2);
  await expect(page.locator(`${PAGE_ONE} [data-pdf-mark-kind="redaction"]`)).toHaveCount(1);

  // Searched again, what a redaction mark covers reads Marked, and nothing is ticked.
  await panel.getByRole('button', { name: 'Search' }).click();
  await expect(panel.getByText('Marked')).toHaveCount(2);
  await expect(panel.getByRole('button', { name: 'Mark' })).toBeDisabled();

  const baked = (await downloadedPdf(page)).toString('latin1');
  expect(baked.match(/\/Subtype\s*\/Redact/g)).toHaveLength(2);
  expectNoPageErrors(pageErrors);
});

// Redaction codes ("Redaction codes"): the shipped sets given on the first read, a set of the person's own made with a
// code, and ticked codes made a mark's overlay words, baked as its OverlayText.
test('Redaction codes are kept, made and picked as a mark’s overlay words', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Report.pdf', await textPdf(1));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);

  await chooseEditing(page);
  await (await officeMenuItem(page, ['Tools', 'Redact', 'Mark for redaction'])).click();
  const box = (await first.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.4, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator(`${PAGE_ONE} [data-pdf-mark-kind="redaction"]`)).toHaveCount(1);
  await page.locator('[data-pdf-pages]').first().focus();
  await page.keyboard.press('v');
  await page.mouse.click(box.x + box.width * 0.45, box.y + box.height * 0.35);
  await (await officeMenuItem(page, ['Format', 'Properties'])).click();
  const look = page.locator('[data-pdf-redaction-look]');
  await look.getByRole('button', { name: 'Redaction codes…' }).click();

  const dialog = page.getByRole('dialog', { name: 'Redaction codes' });
  await expect(dialog.getByRole('button', { name: 'U.S. FOIA' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(dialog.getByRole('button', { name: 'U.S. Privacy Act' })).toBeVisible();
  await dialog.getByRole('checkbox', { name: /^\(b\)\(6\)/ }).check();
  await dialog.getByRole('checkbox', { name: /^\(b\)\(7\)\(C\)/ }).check();
  await page.screenshot({
    path: test.info().outputPath('pdf-redaction-codes-dark.png'),
    animations: 'disabled',
  });

  // A set of the person's own, with a code, kept by LiveDoc.
  await dialog.getByRole('button', { name: 'New set' }).click();
  await dialog.getByRole('textbox', { name: 'Set name' }).fill('Legal');
  await dialog.getByRole('textbox', { name: 'Set name' }).press('Enter');
  await dialog.getByRole('button', { name: 'Legal' }).click();
  await dialog.getByRole('button', { name: 'New code' }).click();
  await dialog.getByRole('textbox', { name: 'Code', exact: true }).fill('Privileged');
  await dialog.getByRole('textbox', { name: 'Meaning', exact: true }).fill('Legal advice');
  await dialog.getByRole('textbox', { name: 'Meaning', exact: true }).press('Enter');
  await expect(dialog.getByRole('checkbox', { name: /^Privileged/ })).toBeVisible();

  await dialog.getByRole('button', { name: 'U.S. FOIA' }).click();
  await dialog.getByRole('checkbox', { name: /^\(b\)\(6\)/ }).check();
  await dialog.getByRole('checkbox', { name: /^\(b\)\(7\)\(C\)/ }).check();
  await dialog.getByRole('button', { name: 'Use 2 codes' }).click();
  await expect(dialog).toBeHidden();
  await expect(look.getByLabel('Overlay text')).toHaveValue('(b)(6), (b)(7)(C)');

  const baked = (await downloadedPdf(page)).toString('latin1');
  // A string's brackets may be escaped in the file.
  expect(baked.replaceAll('\\', '')).toContain('/OverlayText ((b)(6), (b)(7)(C))');

  // Kept by LiveDoc: read again after a reload, the person's own set among the shipped ones.
  await page.reload();
  const again = await pageOneDrawn(page);
  // A reload opens in Reviewing: a mark is selected in Editing.
  await chooseEditing(page);
  const shown = (await again.boundingBox())!;
  await page.locator('[data-pdf-pages]').first().focus();
  await page.keyboard.press('v');
  await page.mouse.click(shown.x + shown.width * 0.45, shown.y + shown.height * 0.35);
  await (await officeMenuItem(page, ['Format', 'Properties'])).click();
  await look.getByRole('button', { name: 'Redaction codes…' }).click();
  await dialog.getByRole('button', { name: 'Legal' }).click();
  await expect(dialog.getByRole('checkbox', { name: /^Privileged/ })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'U.S. FOIA' })).toBeVisible();
  expectNoPageErrors(pageErrors);
});

// Apply redactions ("Applying"): what applying does said before its buttons, Cancel focused; Redact this PDF removes the
// marked words from the stored file itself, the Redact marks gone with them.
test('Apply redactions redacts this PDF: the marked words gone from the file', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Report.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  await markFox(page);

  await (await officeMenuItem(page, ['Tools', 'Redact', 'Apply redactions'])).click();
  const dialog = page.getByRole('dialog', { name: 'Apply redactions' });
  await expect(dialog).toContainText('Apply 2 redactions on 2 pages?', { timeout: 30_000 });
  await expect(dialog).toContainText('Report (redacted)');
  await expect(dialog).toContainText("This can't be undone.");
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('pdf-redact-apply-dark.png') });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.screenshot({ path: test.info().outputPath('pdf-redact-apply-light.png') });
  await page.emulateMedia({ colorScheme: 'dark' });

  await dialog.getByRole('checkbox', { name: 'Also remove hidden information' }).uncheck();
  await dialog.getByRole('button', { name: 'Redact this PDF' }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect
    .poll(async () => (await downloadedPdf(page)).toString('latin1').includes('/Redact'), {
      timeout: 30_000,
    })
    .toBe(false);
  const texts = await pageTextsOf(await downloadedPdf(page));
  expect(texts.every((text) => text.includes('quick brown'))).toBe(true);
  expect(texts.some((text) => text.includes('fox'))).toBe(false);
  await expect(page.locator(`${PAGE_ONE} [data-pdf-mark-kind="redaction"]`)).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('pdf-redact-applied-dark.png') });
  expectNoPageErrors(pageErrors);
});

// Make a redacted copy, the default: a new PDF document beside this one, opened, holding the file redacted; this PDF
// keeps its marks.
test('Apply redactions makes a redacted copy, opened beside this one', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Report.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const original = page.url();
  await pageOneDrawn(page);
  await chooseEditing(page);
  await markFox(page);

  await (await officeMenuItem(page, ['Tools', 'Redact', 'Apply redactions'])).click();
  const dialog = page.getByRole('dialog', { name: 'Apply redactions' });
  await expect(dialog).toContainText('Apply 2 redactions on 2 pages?', { timeout: 30_000 });
  // On a phone both ways stay below the words, the title clear.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('pdf-redact-apply-phone-dark.png') });
  await page.setViewportSize({ width: 1280, height: 900 });
  await dialog.getByRole('button', { name: 'Make a redacted copy' }).click();
  await page.waitForURL((url) => url.href !== original && /\/document\//.test(url.href), {
    timeout: 30_000,
  });
  await pageOneDrawn(page);
  const copy = await downloadedPdf(page);
  expect(copy.toString('latin1')).not.toContain('/Redact');
  const texts = await pageTextsOf(copy);
  expect(texts.some((text) => text.includes('fox'))).toBe(false);
  expect(texts[0]).toContain('quick brown');
  await page.screenshot({ path: test.info().outputPath('pdf-redact-copy-dark.png') });

  await page.goto(original);
  await pageOneDrawn(page);
  await expect(page.locator(`${PAGE_ONE} [data-pdf-mark-kind="redaction"]`)).toHaveCount(1);
  expectNoPageErrors(pageErrors);
});

/** Find text to redact marks both foxes, one a page. */
async function markFox(page: Page): Promise<void> {
  await (await officeMenuItem(page, ['Tools', 'Redact', 'Find text to redact'])).click();
  const panel = page.getByRole('complementary', { name: 'Find text to redact' });
  await panel.getByLabel('Words to redact').fill('fox');
  await panel.getByRole('checkbox', { name: 'Whole words' }).check();
  await panel.getByRole('button', { name: 'Search' }).click();
  await expect(panel.getByRole('status')).toHaveText('2 results');
  await panel.getByRole('button', { name: 'Mark 2' }).click();
  await expect(panel.getByText('Marked')).toHaveCount(2);
}
