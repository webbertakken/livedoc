import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { readTextDocumentFile, type Table } from '@livedoc/text-documents';
import { expect, expectNoPageErrors, pageOwnerHeaders, test } from '../fixtures';
import { officeMenuItem } from './office-menus';

// Merging and splitting cells while suggesting (docs/specs/034-text-documents/review.md "Merging and splitting cells",
// the director's tests): a merge suggested, undone, rejected with a second person's writing typed inside it since (it
// survives Reject), the Reject undone, and accepted; a split rejected and accepted; a Participant's merge kept by the
// room and downloaded as merged.

const BODY = '[role="textbox"][aria-label="Document body"]';
const READY = '[data-text-document-surface="ready"]';
const CARD = '[data-suggestion-card]';
const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? '/api';

test.use({ colorScheme: 'dark' });

async function suggesting(page: Page) {
  // ⌘⌥⇧X (Ctrl+Alt+Shift+X here) switches to Suggesting.
  await page.keyboard.down('Control');
  await page.keyboard.down('Alt');
  await page.keyboard.down('Shift');
  await page.keyboard.press('KeyX');
  await page.keyboard.up('Shift');
  await page.keyboard.up('Alt');
  await page.keyboard.up('Control');
  await expect(page.getByRole('button', { name: 'Mode: Suggesting' })).toBeVisible();
}

async function insertTable(page: Page) {
  await page
    .getByRole('menubar', { name: 'Menu bar' })
    .getByRole('menuitem', { name: 'Insert' })
    .click();
  await page.getByRole('menuitem', { name: 'Table', exact: true }).hover();
  const grid = page.getByRole('menuitem', { name: /^Table, \d+ columns? by \d+ rows?$/ });
  await expect(grid).toBeVisible();
  await grid.locator('[data-size-cell="2x2"]').hover();
  await grid.locator('[data-size-cell="2x2"]').click();
}

/** Selects the cells from `from` to `to` and merges them from the context menu. */
async function merge(page: Page, from: Locator, to: Locator) {
  await from.click();
  await to.click({ modifiers: ['Shift'] });
  await to.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Merge cells' }).click();
}

async function unmerge(page: Page, cell: Locator) {
  await cell.click();
  await (await officeMenuItem(page, ['Format', 'Table', 'Unmerge cells'])).click();
}

async function settle(page: Page, line: string, verb: 'Accept' | 'Reject') {
  const card = page.locator(CARD).filter({ hasText: line });
  await card.click();
  await card.getByRole('button', { name: `${verb} suggestion` }).click();
  await expect(card).toHaveCount(0);
}

async function undo(page: Page) {
  await page.locator(BODY).getByText('Before').click();
  await page.keyboard.press('Control+z');
}

test('a suggested merge and split are accepted, rejected and undone, a second person’s writing kept', async ({
  page,
  browser,
  baseURL,
  pageErrors,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/new?kind=text-document');
  await expect(page.locator(READY)).toBeVisible();
  const body = page.locator(BODY);
  await body.click();
  await page.keyboard.type('Before');
  await insertTable(page);
  const table = body.locator('table.text-document-table').first();
  for (const [i, text] of ['a1', 'b1', 'a2', 'b2'].entries()) {
    if (i > 0) await page.keyboard.press('Tab');
    await page.keyboard.type(text);
  }
  const cell = (text: string) => table.locator('td', { hasText: text });
  const wide = table.locator('td[colspan="2"]');
  await suggesting(page);

  // A merge suggested: merged as in Editing, its card and dashed outline; undone with ⌘Z.
  await merge(page, cell('a1'), cell('b1'));
  await expect(wide).toHaveCount(1);
  await expect(wide).toContainText('a1');
  await expect(wide).toContainText('b1');
  await expect(page.locator(CARD).filter({ hasText: 'Merge: Cells' })).toHaveCount(1);
  await expect(wide).toHaveClass(/text-document-suggested-block-reshape/);
  await page.waitForTimeout(300);
  await table.screenshot({ path: test.info().outputPath('suggested-merge.png') });
  await undo(page);
  await expect(wide).toHaveCount(0);
  await expect(page.locator(CARD).filter({ hasText: 'Merge: Cells' })).toHaveCount(0);
  await expect(table.locator('tr').first().locator('td')).toHaveCount(2);

  // Suggested again; a Participant writes inside it, in what was the second cell's writing.
  await merge(page, cell('a1'), cell('b1'));
  await expect(wide).toHaveCount(1);
  const id = new URL(page.url()).pathname.split('/')[2]!;
  const origin = new URL(baseURL!).origin;
  const headers = await pageOwnerHeaders(page, { Origin: origin });
  const share = await page.request.post(`${apiBase}/documents/${id}/share`, {
    headers,
    data: { role: 'participate' },
  });
  const code = ((await share.json()) as { link: { code: string } }).link.code;
  const ctx = await browser.newContext({
    baseURL,
    colorScheme: 'dark',
    viewport: { width: 1440, height: 900 },
  });
  const peer = await ctx.newPage();
  await peer.goto(`/document/shared?s=${code}`);
  const join = peer.getByRole('button', { name: /^join$/i });
  await expect(join.or(peer.locator(READY))).toBeVisible({ timeout: 30_000 });
  if (await join.isVisible()) await join.click();
  await expect(peer.locator(READY)).toBeVisible();
  await expect(peer.getByRole('button', { name: 'Mode: Suggesting' })).toBeVisible();
  const peerTable = peer.locator(BODY).locator('table.text-document-table').first();
  const peerWide = peerTable.locator('td[colspan="2"]');
  await expect(peerWide).toHaveCount(1, { timeout: 15_000 });
  await peerWide.locator('p', { hasText: 'b1' }).click();
  await peer.keyboard.press('End');
  await peer.keyboard.type(' more');
  await expect(wide).toContainText('b1 more', { timeout: 15_000 });

  // Reject: the cells back, the Participant's writing with its cell; undone, merged again; rejected again.
  await settle(page, 'Merge: Cells', 'Reject');
  await expect(wide).toHaveCount(0);
  await expect(cell('a1')).toHaveCount(1);
  await expect(cell('b1 more')).toHaveCount(1);
  await expect(cell('a1')).not.toContainText('b1');
  await expect(peerTable.locator('td', { hasText: 'b1 more' })).toHaveCount(1, { timeout: 15_000 });
  await undo(page);
  await expect(wide).toHaveCount(1);
  await expect(page.locator(CARD).filter({ hasText: 'Merge: Cells' })).toHaveCount(1);
  await settle(page, 'Merge: Cells', 'Reject');
  await expect(wide).toHaveCount(0);

  // Accept: it stays merged, plain.
  await merge(page, cell('a1'), cell('b1 more'));
  await settle(page, 'Merge: Cells', 'Accept');
  await expect(wide).toHaveCount(1);
  await expect(wide).not.toHaveClass(/text-document-suggested-block/);

  // A split suggested: its card; Reject gives the merge back; Accept leaves two cells.
  await unmerge(page, wide);
  await expect(wide).toHaveCount(0);
  await expect(page.locator(CARD).filter({ hasText: 'Split: Cell' })).toHaveCount(1);
  await expect(table.locator('tr').first().locator('td')).toHaveCount(2);
  await page.waitForTimeout(300);
  await table.screenshot({ path: test.info().outputPath('suggested-split.png') });
  await settle(page, 'Split: Cell', 'Reject');
  await expect(wide).toHaveCount(1);
  await unmerge(page, wide);
  await settle(page, 'Split: Cell', 'Accept');
  await expect(wide).toHaveCount(0);
  await expect(table.locator('tr').first().locator('td')).toHaveCount(2);

  // A merge whose cell gains a paragraph meanwhile: Reject keeps its writing in the first cell and says so.
  const firstRow = table.locator('tr').first().locator('td');
  await merge(page, firstRow.nth(0), firstRow.nth(1));
  await expect(wide).toHaveCount(1);
  await expect(peerWide).toHaveCount(1, { timeout: 15_000 });
  await peerWide.locator('p', { hasText: 'a1' }).click();
  await peer.keyboard.press('End');
  await peer.keyboard.press('Enter');
  await expect(wide.locator('p')).toHaveCount(3, { timeout: 15_000 });
  await settle(page, 'Merge: Cells', 'Reject');
  // Shown in the status band, not only to a screen reader.
  await expect(
    page.locator('p[role="status"]:not(.sr-only)', {
      hasText: 'The merged cell changed while suggested: its writing is in its first cell.',
    }),
  ).toBeVisible();
  await expect(firstRow).toHaveCount(2);
  await expect(firstRow.nth(0)).toContainText('b1 more');

  // A Participant's merge: the room keeps it; downloaded pending, it is written merged.
  await merge(
    peer,
    peerTable.locator('td', { hasText: 'a2' }),
    peerTable.locator('td', { hasText: 'b2' }),
  );
  await expect(page.locator(CARD).filter({ hasText: 'Merge: Cells' })).toHaveCount(1, {
    timeout: 15_000,
  });
  await expect(wide).toContainText('a2');
  await expect(peer.getByText('This can’t be suggested yet.')).toHaveCount(0);
  await ctx.close();
  const download = await officeMenuItem(page, ['File', 'Download', 'OpenDocument format (.odt)']);
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
  const saved = test.info().outputPath('suggested-merge.odt');
  await file.saveAs(saved);
  const read = await readTextDocumentFile(new Uint8Array(readFileSync(saved)));
  expect(read.ok).toBe(true);
  if (read.ok) {
    const written = read.document.body.find((b): b is Table => b.type === 'table')!;
    expect(written.rows[1]!.cells).toHaveLength(1);
    expect(written.rows[1]!.cells[0]!.colSpan).toBe(2);
    expect(written.rows[1]!.cells[0]!.suggested).toBeUndefined();
  }
  expectNoPageErrors(pageErrors);
});
