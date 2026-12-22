import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { dragAcrossFirstLine, dropPdf, PAGE_ONE, pageOneDrawn } from './pdf-document-pages';

// View > Marks (docs/specs/035-pdf-documents/reading-surface.md "View"; keyboard-shortcuts.md "Reading": ⌘⇧8): every
// mark hidden for this person and shown again, by the key and the menu's check; a mark tool taken shows them again.

test('View > Marks hides every mark for this person, and a mark tool shows them again', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Marked.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  const marks = page.locator(`${PAGE_ONE} [data-pdf-mark]`);
  const pages = page.locator('[data-pdf-pages]');

  await pages.focus();
  await page.keyboard.press('u');
  await expect(page.locator('[data-pdf-tool]')).toHaveAttribute('data-pdf-tool', 'highlight');
  await dragAcrossFirstLine(page, first, { from: 2, to: 120 });
  await expect(marks).toHaveCount(1);
  await page.keyboard.press('v');

  // ⌘⇧8 hides them; the menu's check says so.
  await pages.focus();
  await page.keyboard.press('ControlOrMeta+Shift+8');
  await expect(marks).toHaveCount(0);
  const item = await officeMenuItem(page, ['View', 'Marks']);
  await expect(item).toHaveAttribute('aria-checked', 'false');
  await page.screenshot({ path: test.info().outputPath('pdf-marks-hidden-dark.png') });
  // The menu's check shows them again.
  await item.click();
  await expect(marks).toHaveCount(1);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.screenshot({ path: test.info().outputPath('pdf-marks-shown-light.png') });
  await page.emulateMedia({ colorScheme: 'dark' });

  // Hidden again, a mark tool taken shows them.
  await pages.focus();
  await page.keyboard.press('ControlOrMeta+Shift+8');
  await expect(marks).toHaveCount(0);
  await page.keyboard.press('u');
  await expect(marks).toHaveCount(1);

  expectNoPageErrors(pageErrors);
});
