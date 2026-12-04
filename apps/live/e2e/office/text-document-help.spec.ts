import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';

// Help's pages (docs/specs/004-interface-design/office-shell.md "Help's pages"): each opens in a new browser tab,
// leaving the document as it was (Updates, an outside page, is the unit test's); Help improve LiveDoc opens the Report a
// Bug form over the document.

const BODY = '[role="textbox"][aria-label="Document body"]';

test.use({ colorScheme: 'dark' });

// Help names both the menu and its first item: an item is pressed by its id, in the open menu.
const openHelpItem = async (page: Page, item: string) => {
  await page
    .getByRole('menubar', { name: 'Menu bar' })
    .getByRole('menuitem', { name: 'Help' })
    .click();
  await page.locator(`[data-office-item="${item}"]`).click();
};

test('Help’s pages open in a new tab, and Help improve LiveDoc reports a bug', async ({
  page,
  context,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.goto('/new?kind=text-document');
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
  await page.locator(BODY).click();
  await page.keyboard.type('Still here');

  for (const [item, path] of [
    // A text document's Help opens its own landing (docs/specs/018-help/help-app.md "The text document's guides").
    ['help', '/help/tabs/text-documents/'],
    ['training', '/help/getting-started/'],
    ['privacy-policy', '/help/policies/privacy-policy/'],
    ['terms-of-service', '/help/policies/terms/'],
  ] as const) {
    const [tab] = await Promise.all([context.waitForEvent('page'), openHelpItem(page, item)]);
    await expect.poll(() => new URL(tab.url()).pathname).toBe(path);
    await tab.close();
  }
  await expect(page.locator(BODY)).toHaveText('Still here');

  await (await officeMenuItem(page, ['Help', 'Help improve LiveDoc'])).click();
  const report = page.getByRole('dialog', { name: 'Report a Bug' });
  await expect(report).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('help-report-a-bug.png') });
  await page.keyboard.press('Escape');
  await expect(report).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});
