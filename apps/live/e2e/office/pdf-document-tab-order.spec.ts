import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { dragAcrossFirstLine, dropPdf, pageOneDrawn } from './pdf-document-pages';

// Tab and Enter on marks (docs/specs/035-pdf-documents/accessibility.md "Keyboard"; keyboard-shortcuts.md "Selections,
// marks and comments"): Tab from the pages reaches the page's marks in reading order, Enter opens a mark's thread,
// and Tab past the last stop leaves the pages.

test('Tab walks the marks in reading order and Enter opens a thread', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Tabs.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  const pages = page.locator('[data-pdf-pages]');

  // Two highlights on the first line, the right-hand one made first.
  for (const [from, to] of [
    [140, 220],
    [2, 60],
  ] as const) {
    await dragAcrossFirstLine(page, first, { from, to });
    await pages.focus();
    await page.keyboard.press('u');
  }
  const marks = first.locator('[data-pdf-mark-control]');
  await expect(marks).toHaveCount(2);
  const [later, earlier] = await marks.evaluateAll((controls) =>
    controls.map((control) => control.getAttribute('data-pdf-mark-control')),
  );

  // From the pages, Tab reaches the left-hand mark first, then the right-hand one.
  await page.keyboard.press('Escape');
  await pages.focus();
  await page.keyboard.press('Tab');
  await expect(first.locator(`[data-pdf-mark-control="${earlier}"]`)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(first.locator(`[data-pdf-mark-control="${later}"]`)).toBeFocused();
  await page.screenshot({ path: test.info().outputPath('pdf-tab-mark-focused-dark.png') });

  // Enter opens its thread, its field ready.
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Add a comment' })).toBeVisible();
  await page.emulateMedia({ colorScheme: 'light' });
  await page.screenshot({ path: test.info().outputPath('pdf-tab-thread-light.png') });
  await page.emulateMedia({ colorScheme: 'dark' });

  // ⇧Tab goes back to the left-hand mark, and before it to the pages.
  await first.locator(`[data-pdf-mark-control="${later}"]`).focus();
  await page.keyboard.press('Shift+Tab');
  await expect(first.locator(`[data-pdf-mark-control="${earlier}"]`)).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(pages).toBeFocused();

  expectNoPageErrors(pageErrors);
});
