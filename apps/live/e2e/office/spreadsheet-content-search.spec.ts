import type { Page } from '@playwright/test';
import type { ContentSearchDTO } from '@livedoc/api-schema';
import { expect, expectNoPageErrors, pageOwnerHeaders, test } from '../fixtures';

// Content search finds a spreadsheet by its cells (docs/specs/013-workspace/content-search.md "What is searched",
// docs/specs/029-sheets/spreadsheet.md "In the Explorer"): a word typed into a cell reaches the index once the room's
// outbox drains (up to about a minute), and the match names the sheet tab it was found in.

const READY = '[data-spreadsheet-surface="ready"]';
const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? '/api';

async function search(page: Page, q: string): Promise<ContentSearchDTO> {
  const headers = await pageOwnerHeaders(page);
  const res = await page.request.get(`${apiBase}/search/content?q=${encodeURIComponent(q)}`, {
    headers,
  });
  expect(res.ok()).toBe(true);
  return (await res.json()) as ContentSearchDTO;
}

test('a spreadsheet is found by a word in one of its cells', async ({ page, pageErrors }) => {
  test.setTimeout(180_000);
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
  const documentId = new URL(page.url()).pathname.split('/').filter(Boolean)[1];
  const word = `Quokka${Date.now().toString(36)}`;

  const nameBox = page.getByRole('textbox', { name: 'Name box' });
  await nameBox.fill('B3');
  await nameBox.press('Enter');
  await page.keyboard.type(word);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('gridcell', { name: `B3 ${word}` })).toHaveCount(1);

  await expect
    .poll(async () => (await search(page, word)).matches.map((m) => m.documentId), {
      timeout: 150_000,
      intervals: [5_000],
    })
    .toContain(documentId);
  const match = (await search(page, word)).matches.find((m) => m.documentId === documentId)!;
  expect(match.tabName).toBe('Sheet1');
  expect(match.snippet.text).toContain(word);
  await page.screenshot({ path: test.info().outputPath('spreadsheet-content-search.png') });
  expectNoPageErrors(pageErrors);
});
