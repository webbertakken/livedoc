// A spreadsheet's sheets replaced by a file's (docs/specs/027-repositories/native-files.md "A spreadsheet", only the
// file moved; files-and-print.md "Import", D592): every sheet goes, the file's put in seeded through the workbook's
// sheet doors, the open one taken last, the format the file's; a spreadsheet past the base rev is stale and untouched;
// a file that does not read, or a door that refuses, says so and leaves nothing half-made.
import { describe, expect, it } from 'vitest';
import { writeXlsx } from '@livedoc/sheets/files';
import { fakeApi } from '../testing/fake-api';
import { spreadsheetFile } from '../testing/sheet-files';
import { emptyLayout } from '@livedoc/sheets';
import { apiSheetDoors, replaceSpreadsheet } from './replace-spreadsheet';

type Seen = { method: string; path: string; body: unknown };

const SHEETS = '/documents/book1/workbook/sheets';

function server(rev = 4, refuse?: (seen: Seen) => boolean, format = 'ods', status = 409) {
  const seen: Seen[] = [];
  const api = fakeApi(
    new Proxy(
      {},
      {
        has: () => true,
        get: () => async (r: Request) => {
          const text = await r.text();
          const one: Seen = {
            method: r.method,
            path: new URL(r.url).pathname.replace(/^\/api/, ''),
            // A picture's upload is its bytes, not JSON.
            body:
              text && r.headers.get('Content-Type')?.startsWith('image/') !== true
                ? JSON.parse(text)
                : null,
          };
          seen.push(one);
          if (refuse?.(one)) return Response.json({ error: 'sheets_full' }, { status });
          if (one.path === '/documents/book1/workbook')
            return Response.json({
              workbook: { format },
              rev,
              sheets: [
                { id: 'old1', tabId: 't1', title: 'Data' },
                { id: 'old2', tabId: 't2', title: 'Totals' },
              ],
            });
          return one.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({});
        },
      },
    ),
  );
  return { api, seen };
}

const xlsx = (name = 'Totals') =>
  new Uint8Array(
    writeXlsx(
      {
        sheets: [
          {
            name,
            rows: 2,
            cols: 1,
            cells: [
              { r: 0, c: 0, value: { k: 'n' as const, v: 1 } },
              { r: 1, c: 0, value: { k: 'n' as const, v: 2 } },
            ],
          },
        ],
      },
      '',
    ).data,
  );

const input = (baseRev: number | null, bytes = xlsx()) => ({
  documentId: 'book1',
  fileName: 'Budget.xlsx',
  bytes,
  baseRev,
});

const changes = (seen: Seen[]) =>
  seen
    .filter((s) => s.method !== 'GET')
    .map((s) => `${s.method} ${s.path.replace('/documents/book1', '')}`);

describe('replaceSpreadsheet', () => {
  it("puts the file's sheets in place of every sheet, the open one last, in the file's standard", async () => {
    const { api, seen } = server();
    const replaced = await replaceSpreadsheet(api, input(4), 'cli', () => {});
    expect(replaced).toEqual({ ok: true, sheets: 1, report: [] });
    expect(changes(seen)).toEqual([
      'DELETE /workbook/sheets/old2',
      'POST /workbook/sheets',
      'DELETE /workbook/sheets/old1',
      'POST /workbook/conversion',
    ]);
    const put = seen.find((s) => s.method === 'POST' && s.path === SHEETS)!.body as {
      name: string;
      seed: { cells: unknown[] };
    };
    expect(put.name).toBe('Totals');
    expect(put.seed.cells).toHaveLength(2);
    expect(seen.find((s) => s.path.endsWith('/conversion'))!.body).toEqual({ format: 'xlsx' });
  });

  it('names the kept sheet aside when a file sheet takes its name (D592)', async () => {
    const { api, seen } = server();
    await replaceSpreadsheet(api, input(4, xlsx('Data')), 'cli', () => {});
    expect(changes(seen).slice(0, 3)).toEqual([
      'DELETE /workbook/sheets/old2',
      'POST /workbook/sheets/old1/rename',
      'POST /workbook/sheets',
    ]);
    expect(seen.find((x) => x.path.endsWith('/rename'))!.body).toEqual({ name: 'Data 2' });
  });

  it('changes nothing in a spreadsheet that moved past the base rev', async () => {
    const { api, seen } = server(5);
    expect(await replaceSpreadsheet(api, input(4), 'cli', () => {})).toEqual({
      ok: false,
      stale: true,
    });
    expect(changes(seen)).toEqual([]);
  });

  it('replaces whatever the spreadsheet holds without a base rev', async () => {
    const { api } = server(9);
    expect((await replaceSpreadsheet(api, input(null), 'cli', () => {})).ok).toBe(true);
  });

  it('says a file that does not read, and asks nothing', async () => {
    const { api, seen } = server();
    const replaced = await replaceSpreadsheet(
      api,
      { ...input(4), bytes: new Uint8Array([1, 2, 3]) },
      'cli',
      () => {},
    );
    expect(replaced).toMatchObject({ ok: false, stale: false, status: 422 });
    expect(seen).toEqual([]);
  });

  it('throws a refused credential, as the sync reads one', async () => {
    const { api } = server(4, () => true, 'ods', 401);
    await expect(replaceSpreadsheet(api, input(4), 'cli', () => {})).rejects.toThrow();
  });

  it("takes back what it made when a door refuses, and says the api's words", async () => {
    const { api, seen } = server(4, (s) => s.method === 'POST' && s.path === SHEETS && !!s.body);
    const replaced = await replaceSpreadsheet(api, input(4), 'cli', () => {});
    expect(replaced).toMatchObject({ ok: false, stale: false, status: 409, code: 'sheets_full' });
    // The sheet taken out first is put back under its own ids, and the open one never went.
    expect(changes(seen)).toEqual([
      'DELETE /workbook/sheets/old2',
      'POST /workbook/sheets',
      'POST /workbook/sheets',
    ]);
    expect(seen.at(-1)!.body).toEqual({ tabId: 't2', sheetId: 'old2', after: 't1' });
  });

  it("stores the file's pictures in the caller's gallery before the sheets are put in (D628)", async () => {
    const { api, seen } = server();
    const replaced = await replaceSpreadsheet(
      api,
      input(4, spreadsheetFile('Pics', 'picture')),
      'cli',
      () => {},
    );
    expect(replaced.ok).toBe(true);
    expect(changes(seen)[0]).toBe('POST /images');
  });

  it("posts each sheet's comment threads once its cells are there, naming a batch refused", async () => {
    const { api, seen } = server(4, (s) => s.path.endsWith('/file-threads'));
    const replaced = await replaceSpreadsheet(
      api,
      input(4, spreadsheetFile('Notes', 'thread')),
      'cli',
      () => {},
    );
    expect(changes(seen).at(-1)).toMatch(/^POST \/sheets\/[^/]+\/file-threads$/);
    expect(replaced).toMatchObject({ ok: true, report: [expect.stringMatching(/comment/i)] });
  });

  it('says a conversion refused, the sheets replaced', async () => {
    const { api } = server(4, (s) => s.path.endsWith('/conversion'));
    const replaced = await replaceSpreadsheet(api, input(4), 'cli', () => {});
    expect(replaced).toMatchObject({
      ok: true,
      report: [expect.stringMatching(/^The spreadsheet kept its ods format: /)],
    });
  });

  it("converts nothing when the file is in the spreadsheet's standard", async () => {
    const { api, seen } = server(4, undefined, 'xlsx');
    await replaceSpreadsheet(api, input(4), 'cli', () => {});
    expect(changes(seen).some((c) => c.endsWith('/conversion'))).toBe(false);
  });

  it('throws a conversion that fails past the api', async () => {
    const { api } = server(4, (s) => {
      if (s.path.endsWith('/conversion')) throw new Error('the network went');
      return false;
    });
    await expect(replaceSpreadsheet(api, input(4), 'cli', () => {})).rejects.toThrow('network');
  });

  it('throws what is no refusal of the api', async () => {
    const { api } = server(4, (s) => {
      if (s.method === 'DELETE') throw new Error('the network went');
      return false;
    });
    await expect(replaceSpreadsheet(api, input(4), 'cli', () => {})).rejects.toThrow('network');
  });
});

describe('apiSheetDoors', () => {
  // A sheet larger than one request: its first part with the sheet, the rest as writes in order.
  let n = 7;
  const layout = emptyLayout(() => (n = (n * 16807) % 2147483647) / 2147483647, 3000, 4);
  const seed = {
    id: 'big',
    title: 'Big',
    layout,
    cells: layout.rows.flatMap((r) =>
      layout.cols.map((c) => ({
        r,
        c,
        i: { s: 'a long enough text to fill the request'.repeat(4) },
      })),
    ),
  };
  const put = { tabId: 't9', sheetId: 'big', name: 'Big', after: null, seed };

  it('sends a large sheet in parts, first among the tabs for no tab before it', async () => {
    const { api, seen } = server();
    await apiSheetDoors(api, 'book1', {}, () => {}).put(put);
    expect(seen[0]).toMatchObject({ path: SHEETS, body: { after: '', name: 'Big' } });
    expect(seen.slice(1).every((s) => s.path.endsWith('/sheets/big/writes'))).toBe(true);
    expect(seen.length).toBeGreaterThan(1);
  });

  it('puts a kept sheet back first among the tabs', async () => {
    const { api, seen } = server();
    await apiSheetDoors(api, 'book1', {}, () => {}).put({ ...put, restore: true });
    expect(seen).toEqual([
      { method: 'POST', path: SHEETS, body: { tabId: 't9', sheetId: 'big', after: '' } },
    ]);
  });

  it('takes a half-made sheet back out when a part is refused, saying one it cannot', async () => {
    const logs: string[] = [];
    const { api, seen } = server(4, (s) => s.path.endsWith('/writes') || s.method === 'DELETE');
    await expect(apiSheetDoors(api, 'book1', {}, (e) => logs.push(e)).put(put)).rejects.toThrow();
    expect(seen.at(-1)).toMatchObject({ method: 'DELETE', path: `${SHEETS}/big` });
    expect(logs).toEqual(['[workbook] half-made sheet not taken out']);
  });
});
