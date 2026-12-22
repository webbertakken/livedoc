import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { dropPdf, pageOneDrawn } from './pdf-document-pages';

// docs/specs/035-pdf-documents/keyboard-shortcuts.md "Rules": with Settings > Keyboard > "Keyboard Shortcuts" off on
// this device, no key of one character fires a tool, as WCAG 2.1.4 asks; Space and the page keys still scroll, and
// the toolbar still takes every tool.

test('a PDF’s single keys are off while Keyboard Shortcuts is off', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => localStorage.setItem('livedoc:v2:shortcuts-enabled', 'false'));
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Keys.pdf', await textPdf(5));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  const pages = page.locator('[data-pdf-pages]');
  const hand = page.getByRole('button', { name: 'Hand', exact: true });

  // H, Z and U take nothing.
  await pages.focus();
  for (const key of ['h', 'z', 'u', 'Shift+Y']) await page.keyboard.press(key);
  await expect(hand).toHaveAttribute('aria-pressed', 'false');
  await expect(pages).not.toHaveAttribute('data-pdf-area-tool');
  await expect(page.locator('[data-pdf-surface]')).toHaveAttribute('data-pdf-tool', 'select');

  // Space and Page Down still scroll.
  const before = await pages.evaluate((element) => element.scrollTop);
  await page.keyboard.press('Space');
  await expect.poll(() => pages.evaluate((element) => element.scrollTop)).toBeGreaterThan(before);
  const spaced = await pages.evaluate((element) => element.scrollTop);
  await page.keyboard.press('PageDown');
  await expect.poll(() => pages.evaluate((element) => element.scrollTop)).toBeGreaterThan(spaced);

  // The toolbar still takes the Hand, and Escape puts it down.
  await hand.click();
  await expect(hand).toHaveAttribute('aria-pressed', 'true');
  await pages.focus();
  await page.keyboard.press('Escape');
  await expect(hand).toHaveAttribute('aria-pressed', 'false');

  expectNoPageErrors(pageErrors);
});
