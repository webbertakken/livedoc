import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';

// The Spreadsheet tour (docs/specs/029-sheets/spreadsheet-tour.md): the Start Tour button in a spreadsheet's title row
// (D516) runs its steps over A1, the formula bar, the menu bar, the toolbar and Add Sheet, to its last card, and leaves
// the spreadsheet as it was; taken, it stays on offer.

const READY = '[data-spreadsheet-surface="ready"]';

const card = (page: Page) => page.locator('[data-tour-popover]');

async function expectStep(page: Page, label: string) {
  await expect(card(page)).toHaveAttribute('aria-label', label);
}

// The card glides and fades in: a capture waits until it is opaque and has stopped moving.
async function settled(page: Page) {
  let last = '';
  await expect
    .poll(async () => {
      const now = await card(page).evaluate((el) => {
        const r = el.getBoundingClientRect();
        return `${Math.round(r.x)},${Math.round(r.y)},${getComputedStyle(el).opacity}`;
      });
      const still = now === last && now.endsWith(',1');
      last = now;
      return still;
    })
    .toBe(true);
}

test('the spreadsheet tour walks round a spreadsheet and changes nothing', async ({
  page,
  pageErrors,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();

  // First on the right of the title row, before Comment history.
  const start = page.getByRole('button', { name: 'Start Spreadsheets Tour' });
  await expect(start).toBeVisible();
  const startBox = (await start.boundingBox())!;
  const commentsBox = (await page
    .getByRole('button', { name: 'Open comment history' })
    .boundingBox())!;
  expect(startBox.x).toBeLessThan(commentsBox.x);
  await page.screenshot({ path: testInfo.outputPath('spreadsheet-tour-button.png') });

  await start.click();
  await expectStep(page, 'Spreadsheet tour step 1 of 6: Your Spreadsheet');
  const next = card(page).getByRole('button', { name: 'Next' });
  await next.click();
  await expectStep(page, 'Spreadsheet tour step 2 of 6: Type Into Cells');
  await next.click();
  await expectStep(page, 'Spreadsheet tour step 3 of 6: Formulas and the Name Box');
  await settled(page);
  await page.screenshot({ path: testInfo.outputPath('spreadsheet-tour-formula-bar.png') });
  await next.click();
  await expectStep(page, 'Spreadsheet tour step 4 of 6: Every Command');
  await next.click();
  await expectStep(page, 'Spreadsheet tour step 5 of 6: The Toolbar');
  await next.click();
  await expectStep(page, 'Spreadsheet tour step 6 of 6: More Sheets');
  await settled(page);
  await page.screenshot({ path: testInfo.outputPath('spreadsheet-tour-add-sheet.png') });
  await next.click();
  await expectStep(page, 'Spreadsheet tour: That Is Your Spreadsheet');
  await expect(card(page).getByRole('link', { name: 'Learn More' })).toHaveAttribute(
    'href',
    '/help/canvas/plan-tabs/sheets/',
  );
  await settled(page);
  await page.screenshot({ path: testInfo.outputPath('spreadsheet-tour-outro.png') });
  await card(page).getByRole('button', { name: 'Start' }).click();
  await expect(card(page)).toHaveCount(0);

  // Nothing changed: one sheet, A1 empty and still selected, and the tour stays on offer.
  await expect(page.getByRole('tablist', { name: 'Sheets' }).getByRole('tab')).toHaveCount(1);
  await expect(page.getByRole('textbox', { name: 'Name box' })).toHaveValue('A1');
  await expect(page.getByRole('textbox', { name: 'Formula bar' }).first()).toHaveValue('');
  await expect(start).toBeVisible();
  expectNoPageErrors(pageErrors);
});
