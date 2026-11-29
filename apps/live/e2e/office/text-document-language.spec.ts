import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';

// File > Language (docs/specs/034-text-documents/tools.md "Language"): the dialog finds a language by name; the one
// chosen is the document's, carried by the writing as its lang, kept across a reload, and selected when it opens again.

test.use({ colorScheme: 'dark' });

test('a language is chosen from File > Language and kept', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await page.goto('/new?kind=text-document');
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
  const writing = page.locator('[data-region="document"]');
  await expect(writing).not.toHaveAttribute('lang');

  await (await officeMenuItem(page, ['File', 'Language'])).click();
  const dialog = page.getByRole('dialog', { name: 'Language' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('searchbox', { name: 'Search languages' }).fill('fren');
  await page.keyboard.press('ArrowDown');
  await expect(dialog.getByRole('option', { name: /French/ })).toBeFocused();
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('language-dialog.png') });
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(writing).toHaveAttribute('lang', 'fr');

  await page.reload();
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
  await expect(writing).toHaveAttribute('lang', 'fr');
  await (await officeMenuItem(page, ['File', 'Language'])).click();
  await expect(
    page.getByRole('dialog', { name: 'Language' }).getByRole('option', { name: /French/ }),
  ).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Language' })).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});
