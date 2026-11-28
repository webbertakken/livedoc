import type { Page } from '@playwright/test';
import { expect, guestSigFor, mintSignedGuest, ownerHeaders, test } from './fixtures';

// Card tables are gone (docs/specs/029-sheets/sheet.md "Card tables", C6): Setup Sheet offers no start from Plan
// cards, and a sheet that held a card table shows its rows as plain cells, with nothing kept in step with cards.

const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? '/api';
const CANVAS = '[data-canvas-a11y-root]';

const ids = (prefix: string, n: number) =>
  Array.from({ length: n }, (_, i) => `${prefix}${String(i).padStart(4, '0')}`);
const ROWS = ids('r', 20);
const COLS = ids('c', 6);

// Opens a new document of one Sheet tab whose sheet has `layout` and `cells`.
async function openSheet(
  page: Page,
  baseURL: string,
  sheet: { title: string; layout: Record<string, unknown>; cells: unknown[] },
) {
  const owner = await mintSignedGuest(page.request);
  const id = crypto.randomUUID();
  const tabId = crypto.randomUUID();
  const now = Date.now();
  const seeded = await page.request.post(`${apiBase}/documents`, {
    headers: ownerHeaders(owner, { Origin: new URL(baseURL).origin }),
    data: {
      id,
      name: 'Card tables gone',
      tabs: [
        {
          id: tabId,
          name: sheet.title,
          kind: 'sheet',
          opensIn: 'plan',
          elements: [
            {
              id: 'sheet',
              type: 'shape',
              shape: 'plan-sheet',
              x: 120,
              y: 260,
              width: 960,
              height: 560,
              planSheet: { sheetId: 'e2ecards01' },
            },
          ],
        },
      ],
      sheets: [
        {
          id: 'e2ecards01',
          tabId,
          title: sheet.title,
          layout: { rows: ROWS, cols: COLS, ...sheet.layout },
          cells: sheet.cells,
          rev: 0,
          createdAt: now,
          updatedAt: now,
          updatedBy: { id: owner, name: 'Owner', color: '#0ea5e9' },
        },
      ],
    },
  });
  expect(seeded.ok()).toBe(true);
  await page.addInitScript(
    ({ o, sig }) => {
      localStorage.setItem('livedoc:v2:self-id', o);
      if (sig) localStorage.setItem('livedoc:v2:self-sig', sig);
      localStorage.setItem('livedoc:v2:name-confirmed', '1');
    },
    { o: owner, sig: guestSigFor(owner) },
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/document/${id}`);
  await page.locator(CANVAS).waitFor();
}

test('Setup Sheet offers a blank grid, a file or a template, never Plan cards', async ({
  page,
  baseURL,
}) => {
  await openSheet(page, baseURL!, { title: 'Setup', layout: { setupPending: true }, cells: [] });
  const setup = page.getByRole('heading', { name: 'Setup Sheet' });
  await expect(setup).toBeVisible();
  await expect(page.getByText('Start from a layout, a file or a blank grid.')).toBeVisible();
  const starts = page.getByRole('radiogroup', { name: 'Start From' });
  await expect(starts.getByRole('radio')).toHaveText([/Blank/, /Import CSV/]);
  await expect(page.getByRole('radio', { name: /Plan Cards/ })).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('setup-sheet-starts.png') });
});

test('a sheet that held a card table shows its rows as plain cells, with no card controls', async ({
  page,
  baseURL,
}) => {
  const cell = (r: number, c: number, s: string) => ({ r: ROWS[r], c: COLS[c], i: { s } });
  await openSheet(page, baseURL!, {
    title: 'Cards',
    layout: {
      cardTables: [
        {
          id: 'tbl1',
          head: ROWS[0],
          cols: [
            { c: COLS[0], field: 'Title' },
            { c: COLS[1], field: 'State' },
          ],
          rows: { [ROWS[1]!]: 'item-1', [ROWS[2]!]: 'item-2' },
          type: 'task',
          drafts: [ROWS[2]],
          controls: COLS[2],
        },
      ],
    },
    cells: [
      cell(0, 0, 'Title'),
      cell(0, 1, 'State'),
      cell(1, 0, 'Write the brief'),
      cell(1, 1, 'To Do'),
      cell(2, 0, 'Ship it'),
      cell(2, 1, 'Done'),
    ],
  });
  const grid = page.getByRole('grid', { name: 'Cards grid' });
  await expect(grid.locator('[data-sheet-cells]')).toContainText('Write the brief');
  await expect(grid.locator('[data-sheet-cells]')).toContainText('Ship it');
  for (const name of [/Save Card/, /Add Card/, /Cancel Changes/, /Open Card/])
    await expect(page.getByRole('button', { name })).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('card-table-plain-cells.png') });
});
