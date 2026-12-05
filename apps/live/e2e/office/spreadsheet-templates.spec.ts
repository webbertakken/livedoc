import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test, untilHydrated } from '../fixtures';
import { NEW_EDITOR } from '../new-document-open';
import { officeMenuItem } from './office-menus';

// The spreadsheet templates (docs/specs/029-sheets/templates.md): New Document's Spreadsheet pane lists them under
// Money, Work, and People and Life, and a card makes a spreadsheet of one sheet filled from its sheet template, its
// chart a chart of the sheet; `/new?template=` makes one too, and File › New opens the gallery's page.

test.use({ colorScheme: 'dark' });

const READY = '[data-spreadsheet-surface="ready"]';
const sheets = (page: Page) => page.getByRole('tablist', { name: 'Sheets' });

async function expectBudget(page: Page): Promise<void> {
  await expect(page.locator(READY)).toBeVisible({ timeout: 30_000 });
  await expect(sheets(page).getByRole('tab')).toHaveText(['Budget']);
  await expect(page.getByRole('gridcell', { name: 'B5 Rent' })).toHaveCount(1);
  await expect(page.locator('[data-sheet-chart]')).toHaveCount(1);
}

test('Spreadsheet’s pane lists the templates, and a card makes its spreadsheet', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/explorer/home');
  const more = page.getByRole('button', { name: 'More new document choices' });
  await untilHydrated(more);
  await more.click();
  await page.getByRole('menuitem', { name: 'Spreadsheet, blank' }).hover();
  const pane = page.getByRole('group', { name: 'Spreadsheet templates' });
  await expect(pane.getByRole('heading')).toHaveText(['Money', 'Work', 'People and Life']);
  await expect(pane.getByRole('menuitem')).toHaveCount(15);
  await page.screenshot({
    path: test.info().outputPath('spreadsheet-templates-pane.png'),
    animations: 'disabled',
  });
  await pane.getByRole('menuitem', { name: 'Budget Planner' }).click();
  await expect(page).toHaveURL(NEW_EDITOR);
  await expectBudget(page);
  await page.screenshot({
    path: test.info().outputPath('spreadsheet-template-budget.png'),
    animations: 'disabled',
  });
  expectNoPageErrors(pageErrors);
});

test('/new?template= makes a spreadsheet template', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await page.goto('/new?template=budget-planner');
  await page.waitForURL(/\/document\//);
  await expectBudget(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Untitled Budget Planner');
  expectNoPageErrors(pageErrors);
});

test('File › New opens the gallery’s page in a new tab, where a card makes that template', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible({ timeout: 30_000 });
  const [blank] = await Promise.all([
    page.context().waitForEvent('page'),
    (await officeMenuItem(page, ['File', 'New', 'Spreadsheet'])).click(),
  ]);
  await blank.waitForURL(/\/document\//, { timeout: 30_000 });
  await expect(blank.locator(READY)).toBeVisible({ timeout: 30_000 });
  await blank.close();
  const [gallery] = await Promise.all([
    page.context().waitForEvent('page'),
    (await officeMenuItem(page, ['File', 'New', 'From Template Gallery'])).click(),
  ]);
  await gallery.waitForURL(/\/new\?gallery=spreadsheet/);
  await expect(gallery.getByRole('heading', { level: 1 })).toHaveText('Template gallery');
  await expect(gallery.getByRole('heading', { level: 2 })).toHaveText([
    'Start a new spreadsheet',
    'Money',
    'Work',
    'People and Life',
  ]);
  await gallery.screenshot({ path: test.info().outputPath('spreadsheet-gallery.png') });
  await gallery.getByRole('button', { name: 'Budget Planner' }).click();
  await gallery.waitForURL(/\/document\//, { timeout: 30_000 });
  await expectBudget(gallery);
  // Back returns to the gallery the choice was made in.
  await gallery.goBack();
  await expect(gallery.getByRole('heading', { level: 1 })).toHaveText('Template gallery');
  expectNoPageErrors(pageErrors);
});

// The companion sheets as templates of their own: the sheet alone, named as its sheet template, with its chart.
// Each with a cell its formulas work out: a threat's score (3 × 4), the visitors' what-if change (215,000 over
// 205,000), the steps' total process time.
for (const [template, name, computed] of [
  ['threat-register', 'Threat Register', 'G5 12'],
  ['driver-model', 'Driver Model', /^E\d+ \+?4\.9%$/],
  ['value-stream', 'Value Stream', 'C11 28.0'],
] as const) {
  test(`/new?template=${template} makes the ${name} spreadsheet`, async ({ page, pageErrors }) => {
    test.setTimeout(120_000);
    await page.goto(`/new?template=${template}`);
    await page.waitForURL(/\/document\//);
    await expect(page.locator(READY)).toBeVisible({ timeout: 30_000 });
    await expect(sheets(page).getByRole('tab')).toHaveText([name]);
    await expect(page.getByRole('gridcell', { name: computed })).toHaveCount(1);
    await expect(page.locator('[data-sheet-chart]')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Untitled ${name}`);
    await page.screenshot({
      path: test.info().outputPath(`spreadsheet-template-${template}.png`),
      animations: 'disabled',
    });
    expectNoPageErrors(pageErrors);
  });
}
