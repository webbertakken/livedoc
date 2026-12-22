import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { dropPdf, pageOneDrawn } from './pdf-document-pages';

// The Hand (docs/specs/035-pdf-documents/reading-surface.md "The toolbar"; keyboard-shortcuts.md "Tools"): H takes it
// in any mode, a drag moves the pages and selects nothing, V puts it down; Space held is the Hand, let go a screen.

const PAGES = '[data-pdf-pages]';
const scrollTop = (page: import('@playwright/test').Page) =>
  page.locator(PAGES).evaluate((element) => element.scrollTop);

test('the Hand drags the pages, and Space held is the Hand', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Hand.pdf', await textPdf(5));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  const pages = page.locator(PAGES);
  const hand = page.getByRole('button', { name: 'Hand', exact: true });

  // H takes it; the toolbar shows it pressed and Select not.
  await pages.focus();
  await page.keyboard.press('h');
  await expect(hand).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Select', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(pages).toHaveAttribute('data-pdf-hand', 'ready');

  // A drag up moves the pages down the document, and selects no text.
  const box = (await pages.boundingBox())!;
  const x = box.x + box.width / 2;
  await page.mouse.move(x, box.y + 600);
  await page.mouse.down();
  await page.mouse.move(x, box.y + 400, { steps: 5 });
  await expect(pages).toHaveAttribute('data-pdf-hand', 'dragging');
  await page.screenshot({ path: test.info().outputPath('pdf-hand-dragging-dark.png') });
  await page.mouse.move(x, box.y + 200, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => scrollTop(page)).toBeGreaterThanOrEqual(390);
  expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('');

  // V puts it down.
  await page.keyboard.press('v');
  await expect(hand).toHaveAttribute('aria-pressed', 'false');
  await expect(pages).not.toHaveAttribute('data-pdf-hand');

  // Space held is the Hand: a drag moves the pages and no screen turns on its release.
  const before = await scrollTop(page);
  await pages.focus();
  await page.keyboard.down(' ');
  await expect(pages).toHaveAttribute('data-pdf-hand', 'ready');
  await page.mouse.move(x, box.y + 300);
  await page.mouse.down();
  await page.mouse.move(x, box.y + 200, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up(' ');
  await expect(pages).not.toHaveAttribute('data-pdf-hand');
  await expect.poll(() => scrollTop(page)).toBeGreaterThanOrEqual(before + 95);
  const dragged = await scrollTop(page);
  expect(dragged).toBeLessThan(before + 200);

  // Space pressed and let go turns a screen.
  await page.keyboard.press(' ');
  await expect.poll(() => scrollTop(page)).toBeGreaterThan(dragged + 400);

  // Tools > Hand takes it in Viewing too.
  await page.getByRole('button', { name: 'Mode: Reviewing' }).click();
  await page.getByRole('menuitemradio', { name: /Viewing/ }).click();
  await page
    .getByRole('menubar', { name: 'Menu bar' })
    .getByRole('menuitem', { name: 'Tools' })
    .click();
  await page.getByRole('menuitemradio', { name: 'Hand', exact: true }).click();
  await expect(pages).toHaveAttribute('data-pdf-hand', 'ready');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.screenshot({ path: test.info().outputPath('pdf-hand-viewing-light.png') });
  await page.emulateMedia({ colorScheme: 'dark' });

  expectNoPageErrors(pageErrors);
});
