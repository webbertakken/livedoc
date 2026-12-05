import { columnsPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import {
  chooseEditing,
  chooseMode,
  downloadedPdf,
  dropPdf,
  PAGE_ONE,
  pageOneDrawn,
  sha256,
  withEditing,
} from './pdf-document-pages';

// Typing (docs/specs/035-pdf-documents/editing-text.md "Typing"): a press in a box places a caret; typing reflows the
// box within its width, drawn by the engine into the page; Escape leaves the box. Nothing is written to the file yet.

const BOXES = `${PAGE_ONE} [data-pdf-text-box]`;
const FIELD = `${PAGE_ONE} [data-pdf-text-field]`;
const CARET = `${PAGE_ONE} [data-pdf-text-caret]`;

test('typing in a text box reflows it and draws it into the page', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const bytes = await columnsPdf();
  await dropPdf(page, 'Two columns.pdf', bytes);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  const heading = page.locator(BOXES).first();
  await expect(heading).toHaveAttribute('role', 'textbox');
  const before = (await heading.boundingBox())!;
  const drawnBefore = await page.locator(PAGE_ONE).screenshot();

  // A press near the heading's end places the caret there.
  await heading.click({ position: { x: before.width - 2, y: before.height / 2 } });
  const field = page.locator(FIELD);
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('Two columns under one heading across them both');
  await expect(page.locator(CARET)).toHaveAttribute('data-pdf-text-caret', '46');

  // Typing past the box's width breaks it onto a second line: the box grows at its bottom edge.
  await page.keyboard.type(', and a third one that runs on');
  await expect(page.locator(CARET)).toHaveAttribute('data-pdf-text-caret', '76');
  await expect
    .poll(async () => (await heading.boundingBox())!.height)
    .toBeGreaterThan(before.height * 1.6);
  await expect
    .poll(async () => (await page.locator(PAGE_ONE).screenshot()).equals(drawnBefore))
    .toBe(false);
  await page.screenshot({ path: test.info().outputPath('pdf-text-typing.png') });

  // Home goes to the start of the caret's line as drawn; Escape leaves the box.
  await page.keyboard.press('Home');
  await expect(page.locator(CARET)).not.toHaveAttribute('data-pdf-text-caret', '76');
  await page.keyboard.press('Escape');
  await expect(page.locator(CARET)).toHaveCount(0);
  await expect(heading).toBeFocused();

  // Leaving Editing shows the page as typed; nothing is written to the file yet.
  await chooseMode(page, 'Reviewing');
  await expect(page.locator('[data-pdf-text-boxes]')).toHaveCount(0);
  expect((await page.locator(PAGE_ONE).screenshot()).equals(drawnBefore)).toBe(false);
  expect(sha256(await downloadedPdf(page))).toBe(sha256(bytes));
  expectNoPageErrors(pageErrors);
});
