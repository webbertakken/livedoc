import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';

// Leaving the page (plan 0020; docs/specs/029-sheets/sheet-store.md "Leaving the page", D579): a cell typed and the
// page reloaded at once, its write still unanswered, is kept in this browser and sent again on the next open; the
// browser asks before the page goes, and the title row says Saving until the write lands.

const READY = '[data-spreadsheet-surface="ready"]';

const shown = (page: Page, text: string) =>
  page.locator('[data-sheet-text]').filter({ hasText: new RegExp(`^${text}$`) });

async function select(page: Page, cell: string) {
  const nameBox = page.getByRole('textbox', { name: 'Name box' });
  await nameBox.fill(cell);
  await nameBox.press('Enter');
}

test('a cell typed and the page reloaded at once is kept and sent on the next open', async ({
  page,
  pageErrors,
}, testInfo) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();

  // The write never reaches the server before the page goes: held, as a slow connection holds it, and gone with
  // the page; the next page's writes go through.
  let held = 0;
  let holding = true;
  await page.route('**/sheets/*/writes', async (route) => {
    if (holding) {
      held++;
      return;
    }
    await route.continue();
  });
  const asked: string[] = [];
  page.on('dialog', (dialog) => {
    asked.push(dialog.type());
    void dialog.accept();
  });

  await select(page, 'B2');
  await page.keyboard.type('Kept');
  await page.keyboard.press('Enter');
  await expect(shown(page, 'Kept')).toHaveCount(1);
  await expect.poll(() => held).toBeGreaterThan(0);
  await expect(page.getByRole('button', { name: 'Saving…' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('saving.png'), animations: 'disabled' });

  holding = false;
  await page.reload();
  expect(asked).toContain('beforeunload');
  await expect(page.locator(READY)).toBeVisible();
  await expect(shown(page, 'Kept')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'All changes saved' })).toBeVisible();

  // Stored by the server, not only shown from this browser's copy.
  await page.evaluate(() => indexedDB.deleteDatabase('livedoc-sheet-writes'));
  await page.reload();
  await expect(page.locator(READY)).toBeVisible();
  await expect(shown(page, 'Kept')).toHaveCount(1);
  expectNoPageErrors(pageErrors);
});
