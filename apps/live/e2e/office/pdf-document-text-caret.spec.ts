import type { Page } from '@playwright/test';
import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { dropPdf, PAGE_ONE, pageOneDrawn } from './pdf-document-pages';

// The text caret by keyboard alone (docs/specs/035-pdf-documents/accessibility.md "Keyboard alone"): Enter on the
// pages with Select in hand places a caret at the start of the page's text; ⇧⌥→ selects by word; U highlights the
// selection; ⌘⌥M comments on it; Escape removes it; each move is said.

const said = (page: Page) => page.locator('[data-pdf-caret-said]');
const caret = (page: Page) => page.locator(`${PAGE_ONE} [data-pdf-text-caret]`);

test('a text caret selects, highlights and comments by keyboard', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Lease.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  await page.locator('[data-pdf-pages]').focus();

  // Enter places the caret at the start of page one's text, drawn at its left and said.
  await page.keyboard.press('Enter');
  await expect(caret(page)).toBeVisible();
  await expect(said(page)).toHaveText(/^Caret at the start of page 1: /);
  const pageBox = (await first.boundingBox())!;
  const start = (await caret(page).boundingBox())!;
  expect(start.x - pageBox.x).toBeLessThan(pageBox.width / 3);
  await page.screenshot({ path: test.info().outputPath('pdf-text-caret.png') });

  // ⌥→ moves by word, the caret going right; ⇧⌥→ twice selects two words from there.
  await page.keyboard.press('Alt+ArrowRight');
  await expect.poll(async () => (await caret(page).boundingBox())!.x).toBeGreaterThan(start.x);
  await page.keyboard.press('Shift+Alt+ArrowRight');
  await page.keyboard.press('Shift+Alt+ArrowRight');
  await expect(said(page)).toHaveText(/^Selected: \S+ \S+$/);
  await expect(page.locator(`${PAGE_ONE} [data-pdf-text-selection]`)).toHaveCount(1);
  await page.screenshot({ path: test.info().outputPath('pdf-text-caret-selected.png') });

  // U highlights the selection; the caret stays where it was.
  await page.keyboard.press('u');
  await expect(page.locator(`${PAGE_ONE} [data-pdf-mark-kind="highlight"]`)).toHaveCount(1);
  await expect(caret(page)).toBeVisible();

  // ⇧→ selects again; ⌘⌥M opens the draft on it, ⌘↵ sends it.
  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('Shift+Alt+ArrowRight');
  await expect(said(page)).toHaveText(/^Selected: /);
  await page.keyboard.press('Control+Alt+M');
  const draft = page.getByRole('group', { name: 'New comment' });
  await expect(draft.getByRole('textbox', { name: 'Add a comment' })).toBeFocused();
  await page.keyboard.type('Check this figure.');
  await page.keyboard.press('Control+Enter');
  await expect(page.getByRole('group', { name: /^Comment by / })).toContainText(
    'Check this figure.',
  );

  // Escape removes the caret.
  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('Escape');
  await expect(caret(page)).toHaveCount(0);
  await expect(said(page)).toHaveText('Caret removed');

  expectNoPageErrors(pageErrors);
});
