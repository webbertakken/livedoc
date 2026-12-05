// Throwaway (plan 0019 Phase 19 box 1): LiveDoc beside Webber's Google captures, light scheme, at their scale.
import { expect, test } from '../fixtures';
import { officeMenuItem } from './office-menus';

const OUT = '/home/webber/Repositories/livedoc/plans/assets/0019/pr/phase19';
test.use({ colorScheme: 'light', deviceScaleFactor: 1.75 });

test('walk: empty document and Preferences', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1779, height: 734 });
  await page.goto('/new?kind=text-document');
  await page.waitForURL(/\/document\//);
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/livedoc-empty-document.png` });
  await page.setViewportSize({ width: 1440, height: 900 });
  await (await officeMenuItem(page, ['Tools', 'Preferences'])).click();
  const dialog = page.getByRole('dialog', { name: 'Preferences' });
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(300);
  await dialog.screenshot({ path: `${OUT}/livedoc-preferences-general.png` });
  const tabs = dialog.getByRole('tab');
  if ((await tabs.count()) > 1) {
    await tabs.nth(1).click();
    await page.waitForTimeout(300);
    await dialog.screenshot({ path: `${OUT}/livedoc-preferences-substitutions.png` });
  }
});
