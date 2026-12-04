import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';

// The outline's first state (links-and-navigation.md "The outline", Its first state): with nothing remembered in this
// browser, a text document opens with the outline open on a window wider than a tablet and closed on a narrower one;
// once closed, it stays closed.

test.use({ firstPanels: true });

async function newDocument(page: Page) {
  await page.goto('/new?kind=text-document');
  await page.waitForURL(/\/document\//);
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
}

test('the outline starts open on a wide window, and stays closed once closed', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await newDocument(page);
  const outline = page.getByRole('complementary', { name: 'Outline' });
  await expect(outline).toBeVisible();
  await expect(outline).toContainText('Headings you add to the document will appear here.');
  await page.screenshot({ path: test.info().outputPath('outline-first-state.png') });
  await outline.getByRole('button', { name: 'Close Outline' }).click();
  await expect(outline).toBeHidden();
  await page.reload();
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
  await expect(outline).toBeHidden();
  expectNoPageErrors(pageErrors);
});

test('the outline starts closed on a tablet-wide window', async ({ page, pageErrors }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1024, height: 900 });
  await newDocument(page);
  await expect(page.getByRole('complementary', { name: 'Outline' })).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});
