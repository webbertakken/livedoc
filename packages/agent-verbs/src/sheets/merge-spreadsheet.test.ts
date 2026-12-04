// docs/specs/027-repositories/native-files.md "A spreadsheet", both moved: the file and its base read as File › Open
// reads them, each sheet's writes one strict changeset at the revision read, merged again when a sheet moved, up to
// SYNC_MERGE_ATTEMPTS; a file that does not read, or a refusal, says so.
import { describe, expect, it } from 'vitest';
import { writeXlsx } from '@livedoc/sheets/files';
import { fakeApi } from '../testing/fake-api';
import { sheetsOf } from '../testing/merge-sheets';
import { mergeSpreadsheet, spreadsheetRowsOf, SYNC_MERGE_ATTEMPTS } from './merge-spreadsheet';

type Seen = { method: string; path: string; body: unknown };

const SHEETS = '/documents/book1/sheets';

// LiveDoc's spreadsheet: Data, A1 "Tea" and B1 3, at revision 7.
const LIVE = sheetsOf('l', { Data: [['Tea', '3']] }).map((s) => ({ ...s, tabId: s.id }));

/** A server answering LiveDoc's sheets, and each changeset as `answer` says (by its number, from 1). */
function server(answer: (n: number) => Response = () => Response.json({})) {
  const seen: Seen[] = [];
  let changesets = 0;
  const api = fakeApi(
    new Proxy(
      {},
      {
        has: () => true,
        get: () => async (r: Request) => {
          const text = await r.text();
          const one = {
            method: r.method,
            path: new URL(r.url).pathname.replace(/^\/api/, ''),
            body: text ? JSON.parse(text) : null,
          };
          seen.push(one);
          if (one.path === SHEETS) return Response.json({ sheets: LIVE });
          return answer(++changesets);
        },
      },
    ),
  );
  return { api, seen };
}

type More = { r: number; c: number; value: { k: 's'; v: string } }[];

const xlsx = (b1: number, name = 'Data', more: More = []) =>
  new Uint8Array(
    writeXlsx(
      {
        sheets: [
          {
            name,
            rows: 1 + more.length,
            cols: 2,
            cells: [
              { r: 0, c: 0, value: { k: 's' as const, v: 'Tea' } },
              { r: 0, c: 1, value: { k: 'n' as const, v: b1 } },
              ...more,
            ],
          },
        ],
      },
      '',
    ).data,
  );

const input = (bytes: Uint8Array<ArrayBuffer>, base: Uint8Array<ArrayBuffer> | null = xlsx(3)) => ({
  documentId: 'book1',
  fileName: 'Budget.xlsx',
  bytes,
  base,
  path: 'docs/Budget.xlsx',
  summary: 'From docs/Budget.xlsx',
});

const changesets = (seen: Seen[]) => seen.filter((s) => s.method === 'POST');

describe('mergeSpreadsheet', () => {
  it('sends the file’s change as one strict changeset a sheet at the revision read', async () => {
    const { api, seen } = server();
    const lines: string[] = [];
    const merged = await mergeSpreadsheet(api, input(xlsx(4)), 'cli', (l) => lines.push(l));
    expect(merged).toEqual({ ok: true, conflicts: [], unapplied: [], baseless: false });
    expect(changesets(seen)).toEqual([
      {
        method: 'POST',
        path: '/documents/book1/sheets/l0/changesets',
        body: {
          writes: [{ kind: 'cells', cells: [{ r: 'l0r0', c: 'l0c1', i: { n: 4 } }] }],
          summary: 'From docs/Budget.xlsx',
          rev: 7,
          strict: true,
        },
      },
    ]);
    expect(lines.at(-1)).toMatch(/^\[workbook\] merged /);
  });

  it('adds a row the file added under an id of its own', async () => {
    const { api, seen } = server();
    const file = xlsx(3, 'Data', [{ r: 1, c: 0, value: { k: 's', v: 'Milk' } }]);
    expect(await mergeSpreadsheet(api, input(file), 'cli', () => {})).toMatchObject({ ok: true });
    const body = changesets(seen)[0]!.body as {
      writes: { changes: { k: string; ids: string[] }[] }[];
    };
    expect(body.writes[0]!.changes[0]).toMatchObject({ k: 'insertRows', after: 'l0r0' });
    expect(body.writes[0]!.changes[0]!.ids[0]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('is baseless without a base, or with one that does not read', async () => {
    const { api } = server();
    const none = await mergeSpreadsheet(api, input(xlsx(4), null), 'cli', () => {});
    expect(none).toMatchObject({ ok: true, conflicts: ['Data!B1'], baseless: true });
    const lines: string[] = [];
    const unread = await mergeSpreadsheet(api, input(xlsx(4), new Uint8Array([1, 2])), 'cli', (l) =>
      lines.push(l),
    );
    expect(unread).toMatchObject({ ok: true, baseless: true });
    expect(lines.some((l) => l.startsWith('[workbook] merge base unread'))).toBe(true);
  });

  it('refuses a file that does not read, with the reader’s words', async () => {
    const { api, seen } = server();
    const merged = await mergeSpreadsheet(api, input(new Uint8Array([1, 2, 3])), 'cli', () => {});
    expect(merged).toMatchObject({
      ok: false,
      status: 422,
      code: expect.any(String),
      message: expect.any(String),
    });
    expect(seen).toEqual([]);
  });

  it('merges again from a fresh read when a sheet moved, and gives up past the attempts', async () => {
    const stale = () => Response.json({ error: 'stale_sheet' }, { status: 412 });
    const once = server((n) => (n === 1 ? stale() : Response.json({})));
    expect(await mergeSpreadsheet(once.api, input(xlsx(4)), 'cli', () => {})).toMatchObject({
      ok: true,
    });
    expect(changesets(once.seen)).toHaveLength(2);
    const always = server(stale);
    expect(await mergeSpreadsheet(always.api, input(xlsx(4)), 'cli', () => {})).toEqual({
      ok: false,
      status: 412,
      code: 'stale_sheet',
      message: expect.stringContaining(`${SYNC_MERGE_ATTEMPTS} attempts`),
    });
    expect(changesets(always.seen)).toHaveLength(SYNC_MERGE_ATTEMPTS);
  });

  it('answers a refusal in the api’s words, and throws a refused credential or a failure', async () => {
    const refused = server(() => Response.json({ error: 'forbidden' }, { status: 403 }));
    expect(await mergeSpreadsheet(refused.api, input(xlsx(4)), 'cli', () => {})).toMatchObject({
      ok: false,
      status: 403,
      code: 'forbidden',
      message: expect.stringMatching(/^Nothing more was merged: /),
    });
    const signedOut = server(() => Response.json({ error: 'unauthorized' }, { status: 401 }));
    await expect(
      mergeSpreadsheet(signedOut.api, input(xlsx(4)), 'cli', () => {}),
    ).rejects.toThrow();
    const broken = server(() => new Response('no', { status: 500 }));
    await expect(mergeSpreadsheet(broken.api, input(xlsx(4)), 'cli', () => {})).rejects.toThrow();
  });
});

describe('spreadsheetRowsOf', () => {
  it('reads each sheet’s rows as their inputs with a tab between, or none when the file does not read', async () => {
    const file = xlsx(3, 'Data', [{ r: 1, c: 0, value: { k: 's', v: 'Milk' } }]);
    expect(await spreadsheetRowsOf('Budget.xlsx', file, () => {})).toEqual(['Tea\t3', 'Milk']);
    expect(await spreadsheetRowsOf('Budget.xlsx', new Uint8Array([1]), () => {})).toBeNull();
  });
});
