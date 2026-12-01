import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';

// File › Share › Publish to Web (docs/specs/029-sheets/files-and-print.md "Copies, sharing and publishing", D704) and
// a spreadsheet's embed (surface.md "Layout", D705): Publish makes a view link of the whole workbook; its Link opens
// the share view, its Embed the embed, on the sheet chosen; the embed draws the grid and the sheet bar alone, Open in
// LiveDoc at the bar's end; Stop publishing turns the link off.

const READY = '[data-spreadsheet-surface="ready"]';

test.use({ colorScheme: 'dark' });

async function select(page: Page, range: string) {
  const nameBox = page.getByRole('textbox', { name: 'Name box' });
  await nameBox.fill(range);
  await nameBox.press('Enter');
}

const srcOf = (iframe: string) => /src="([^"]+)"/.exec(iframe)![1]!;

test('Publish to Web hands out the workbook’s link and a chromeless embed', async ({
  page,
  browser,
  baseURL,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
  await select(page, 'B2');
  await page.keyboard.type('Sheet one');
  await page.keyboard.press('Enter');
  await page
    .getByRole('button', { name: /add sheet/i })
    .first()
    .click();
  await expect(page.getByRole('tab', { name: 'Sheet2', selected: true })).toBeVisible();
  await select(page, 'C3');
  await page.keyboard.type('Sheet two');
  await page.keyboard.press('Enter');

  // Unpublished: what it does, and Publish.
  await (await officeMenuItem(page, ['File', 'Share', 'Publish to Web'])).click();
  const dialog = page.getByRole('dialog', { name: 'Publish to the web' });
  await expect(dialog).toContainText('Anyone with the link can see this spreadsheet');
  await expect(dialog).toContainText('Every sheet is visible.');
  await dialog.getByRole('button', { name: 'Publish' }).click();

  // Published: the Link, opening on Sheet2 when chosen, and the Embed.
  const link = dialog.getByRole('textbox', { name: 'Link' });
  await expect(link).toHaveValue(/\/document\/shared\?s=\w+$/);
  await dialog.getByRole('combobox', { name: 'Opens on' }).selectOption({ label: 'Sheet2' });
  await expect(dialog).toContainText('Opens on Sheet2. Every sheet is visible.');
  await expect(link).toHaveValue(/#t=/);
  await page.waitForTimeout(300);
  await page.screenshot({ path: test.info().outputPath('publish-dialog.png') });
  await dialog.getByRole('tab', { name: 'Embed' }).click();
  const iframe = await dialog.getByRole('textbox', { name: 'Embed code' }).inputValue();
  expect(iframe).toMatch(/^<iframe src="[^"]+\/embed\?s=\w+#t=[^"]+"/);

  // The embed: the grid and the sheet bar alone, on Sheet2, Open in LiveDoc in the bar.
  const ctx = await browser.newContext({
    baseURL,
    colorScheme: 'dark',
    viewport: { width: 900, height: 520 },
  });
  const embed = await ctx.newPage();
  await embed.goto(srcOf(iframe));
  await expect(embed.locator(READY)).toBeVisible({ timeout: 30_000 });
  await expect(embed.getByRole('tab', { name: 'Sheet2', selected: true })).toBeVisible();
  await expect(embed.getByRole('gridcell', { name: 'C3 Sheet two' })).toHaveCount(1);
  await expect(embed.getByRole('menubar')).toHaveCount(0);
  await expect(embed.locator('[data-region="formulabar"]')).toHaveCount(0);
  const badge = embed.locator('[data-sheet-summary] ~ [data-embed-open]');
  await expect(badge).toHaveText('Open in LiveDoc');
  await expect(embed.locator('[data-embed-open]')).toHaveCount(1);
  await embed.getByRole('tab', { name: 'Sheet1' }).click();
  await expect(embed.getByRole('gridcell', { name: 'B2 Sheet one' })).toHaveCount(1);
  await embed.waitForTimeout(300);
  await embed.screenshot({ path: test.info().outputPath('publish-embed.png') });

  // Stop publishing: the link no longer opens.
  const address = await (async () => {
    await dialog.getByRole('tab', { name: 'Link' }).click();
    return link.inputValue();
  })();
  await dialog.getByRole('button', { name: 'Stop publishing' }).click();
  await expect(dialog.getByRole('button', { name: 'Publish' })).toBeVisible();
  const reader = await ctx.newPage();
  await reader.goto(address);
  await expect(reader.locator(READY)).toHaveCount(0);
  await expect(reader.getByText(/not found|no longer|doesn.t exist/i).first()).toBeVisible({
    timeout: 30_000,
  });
  await ctx.close();
  expectNoPageErrors(pageErrors);
});
