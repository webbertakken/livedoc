import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from '../office/office-menus';
import { selectCell } from '../office/sheet-cells';

// A self-host with every optional service off (docs/specs/003-system-architecture/e2e-smoke.md "Self-hosted"): a
// spreadsheet still works whole there. It is typed in and worked out, kept across a reload and downloaded as .ods; Insert
// Image's two items are dimmed with why, as image storage is not set up (docs/specs/029-sheets/inserted-objects.md);
// and an import, once allowed, says the server does not fetch from the web (imports.md, S4).

const READY = '[data-spreadsheet-surface="ready"]';

const shown = (page: Page, text: string) =>
  page.locator('[data-sheet-text]').filter({ hasText: new RegExp(`^${text}$`) });

async function typeInto(page: Page, cell: string, input: string) {
  await selectCell(page, cell);
  await page.keyboard.type(input);
  await page.keyboard.press('Enter');
}

// Every api answer of 500 or more the page received, as `<status> <path>`.
function serverFailures(page: Page): string[] {
  const failures: string[] = [];
  page.on('response', (res) => {
    const url = new URL(res.url());
    if (url.pathname.startsWith('/api/') && res.status() >= 500)
      failures.push(`${res.status()} ${url.pathname}`);
  });
  return failures;
}

test('a spreadsheet works whole, its pictures and imports said to be off', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  const failures = serverFailures(page);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();

  await typeInto(page, 'A1', 'Kept at home');
  await typeInto(page, 'B1', '1200');
  await typeInto(page, 'B2', '=B1*12');
  await expect(shown(page, '14400')).toHaveCount(1);

  // Both of Insert Image's items keep their bytes in image storage: dimmed, with why.
  for (const item of ['Insert Image over Cells', 'Insert Image in Cell']) {
    const dimmed = await officeMenuItem(page, ['Insert', 'Image', item]);
    await expect(dimmed).toHaveAttribute('aria-disabled', 'true');
    await expect(dimmed).toContainText('Unavailable');
    await dimmed.hover();
    await expect(page.getByRole('tooltip')).toContainText(
      "Image uploads aren't enabled on this deployment",
    );
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  }

  // An import, once allowed, is told this server does not fetch.
  await typeInto(page, 'A3', '=IMPORTDATA("https://example.com/prices.csv")');
  await page.getByRole('button', { name: 'Allow Access' }).click();
  await expect(shown(page, '#N/A')).toHaveCount(1);
  await page.screenshot({ path: test.info().outputPath('spreadsheet-self-hosted.png') });

  // Kept: read back after a reload.
  await expect(page.getByRole('button', { name: 'All changes saved' })).toBeVisible();
  await page.reload();
  await expect(page.locator(READY)).toBeVisible();
  for (const text of ['Kept at home', '1200', '14400'])
    await expect(shown(page, text)).toHaveCount(1);

  // Downloaded in its own standard.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    (await officeMenuItem(page, ['File', 'Download', 'OpenDocument (.ods)'])).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.ods$/);
  // The only failing answers are the gallery probe's expected images_unavailable.
  expect(failures.filter((f) => !/^503 \/api\/images(\/|$)/.test(f))).toEqual([]);
  expectNoPageErrors(pageErrors);
});
