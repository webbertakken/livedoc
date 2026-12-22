import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { chooseEditing, dropPdf, pageOneDrawn } from './pdf-document-pages';

// Edit text, T, O and L (docs/specs/035-pdf-documents/reading-surface.md "Edit"; keyboard-shortcuts.md "Tools"): Edit
// text is checked in Editing while no other tool is in hand, and taking it puts the one in hand down; O and L take the
// Object tool and the Link tool as their buttons do.

test('T puts every Editing tool down, O and L take theirs', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Edit text.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  const pages = page.locator('[data-pdf-pages]');
  const pressed = (name: string) => page.getByRole('button', { name, exact: true });

  // Editing opens on Edit text.
  await expect(pressed('Edit text')).toHaveAttribute('aria-pressed', 'true');

  // O takes the Object tool; T puts it down.
  await pages.focus();
  await page.keyboard.press('o');
  await expect(pressed('Object tool')).toHaveAttribute('aria-pressed', 'true');
  await expect(pressed('Edit text')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('t');
  await expect(pressed('Object tool')).toHaveAttribute('aria-pressed', 'false');
  await expect(pressed('Edit text')).toHaveAttribute('aria-pressed', 'true');

  // L takes the Link tool; the toolbar's Edit text puts it down.
  await pages.focus();
  await page.keyboard.press('l');
  await expect(pressed('Link')).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: test.info().outputPath('pdf-edit-text-link-dark.png') });
  await pressed('Edit text').click();
  await expect(pressed('Link')).toHaveAttribute('aria-pressed', 'false');
  await expect(pressed('Edit text')).toHaveAttribute('aria-pressed', 'true');

  // The Hand is put down by T too.
  await pages.focus();
  await page.keyboard.press('h');
  await expect(pressed('Hand')).toHaveAttribute('aria-pressed', 'true');
  await expect(pressed('Edit text')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('t');
  await expect(pressed('Hand')).toHaveAttribute('aria-pressed', 'false');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.screenshot({ path: test.info().outputPath('pdf-edit-text-light.png') });

  expectNoPageErrors(pageErrors);
});
