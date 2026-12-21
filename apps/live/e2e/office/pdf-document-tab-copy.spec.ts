import { expect, expectNoPageErrors, openStartBlank, test } from '../fixtures';

// files-print-and-sync.md "Other kinds meeting a PDF"; live-app.md: a tab's Export > PDF keeps a PDF copy in LiveDoc,
// said by a toast whose Open shows the PDF document in a new browser tab.

test.use({ viewport: { width: 1280, height: 860 } });

test('a tab’s PDF export keeps a PDF copy, opened from its toast', async ({
  page,
  context,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await openStartBlank(page);
  await page.getByRole('button', { name: 'Tab menu' }).click();
  await page
    .getByRole('dialog', { name: 'Tab menu' })
    .getByRole('button', { name: 'Export', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Export Tab' });
  await dialog.getByRole('button', { name: /^PDF/ }).click();
  await dialog.getByRole('button', { name: 'Keep a PDF copy in LiveDoc' }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect(page.getByText(/^Kept a PDF copy of “.+”\.$/)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('tab-kept-copy.png') });
  const [opened] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('button', { name: /^Open the PDF copy of/ }).click(),
  ]);
  await expect(opened.locator('[data-pdf-surface="ready"]')).toBeVisible({ timeout: 30_000 });
  expectNoPageErrors(pageErrors);
});
