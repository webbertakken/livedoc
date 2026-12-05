import { describe, expect, it } from 'vitest';
import type { VerbContext } from '@livedoc/agent-verbs';
import { SPREADSHEET_FILE_BYTES_MAX } from '@livedoc/agent-verbs';
import { ApiError, createApiClient } from '@livedoc/api-client';
import { tabEtag } from '@livedoc/api-schema';
import { parseLinkFile } from '../link-file';
import { nativeAdapterOf, NATIVE_ADAPTERS } from './registry';
import { SPREADSHEET_ADAPTER } from './spreadsheet-adapter';

// docs/specs/027-repositories/native-files.md "A spreadsheet's form", "A spreadsheet": an ODF spreadsheet is its
// `.fods` (or `.ods` as packages), an OOXML one its `.xlsx`, read at the workbook rev the file answers; one file holds
// every sheet tab; a changed file replaces the sheets, or is merged by rows and cells.

const linkOf = (form?: string) =>
  parseLinkFile(
    `[covers]\nfolder = "f"\n[mirror]\nlevel = "files"\n${form ? `[spreadsheets]\nform = "${form}"\n` : ''}`,
    '/repo/livedoc.toml',
  );
const flat = linkOf();
const packaged = linkOf('package');
const ref = { documentId: 'd/1', tabId: 't 1' };

type Asked = { method: string; path: string; body: unknown };

function contextOf(answer: (asked: Asked) => Response | Promise<Response>): {
  ctx: VerbContext;
  asked: Asked[];
  lines: string[];
} {
  const asked: Asked[] = [];
  const lines: string[] = [];
  const api = createApiClient({
    baseUrl: 'https://docs.nu/api',
    fetch: async (request) => {
      const url = new URL(request.url);
      const text = await request.text();
      const one = {
        method: request.method,
        path: url.pathname.replace(/^\/api/, '') + url.search,
        body: text ? (JSON.parse(text) as unknown) : null,
      };
      asked.push(one);
      return answer(one);
    },
    headers: () => ({}),
  });
  const ctx = { api, log: (line: string) => lines.push(line) } as unknown as VerbContext;
  return { ctx, asked, lines };
}

const utf8 = (text: string) => new TextEncoder().encode(text);

// A flat ODF spreadsheet: one sheet, its rows' cells as given.
const fods = (rows: string[][], name = 'Data') =>
  utf8(
    `<?xml version="1.0"?><office:document xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" ` +
      `xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" ` +
      `xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.3" ` +
      `office:mimetype="application/vnd.oasis.opendocument.spreadsheet"><office:body><office:spreadsheet>` +
      `<table:table table:name="${name}">${rows
        .map(
          (row) =>
            `<table:table-row>${row
              .map(
                (v) =>
                  `<table:table-cell office:value-type="string"><text:p>${v}</text:p></table:table-cell>`,
              )
              .join('')}</table:table-row>`,
        )
        .join('')}</table:table></office:spreadsheet></office:body></office:document>`,
  );

// LiveDoc's spreadsheet as the api answers it: one sheet "Data", A1 "Tea", at workbook rev 4.
const LIVE_SHEET = {
  id: 's1',
  tabId: 't 1',
  title: 'Data',
  rev: 9,
  layout: { rows: ['r0', 'r1', 'r2'], cols: ['c0', 'c1'] },
  cells: [{ r: 'r0', c: 'c0', i: { s: 'Tea' } }],
};

const spreadsheetApi = (asked: Asked, rev = 4) => {
  if (asked.path === '/documents/d%2F1/workbook?rows=0-0')
    return Response.json({
      workbook: { format: 'ods' },
      rev,
      sheets: [{ id: 's1', tabId: 't 1', title: 'Data' }],
    });
  if (asked.path === '/documents/d%2F1/sheets') return Response.json({ sheets: [LIVE_SHEET] });
  return asked.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({});
};

describe('the spreadsheet adapter', () => {
  it('is the registry’s adapter for sheet tabs, its file holding every one of them', () => {
    expect(nativeAdapterOf('sheet')).toBe(SPREADSHEET_ADAPTER);
    expect(NATIVE_ADAPTERS).toContain(SPREADSHEET_ADAPTER);
    expect(SPREADSHEET_ADAPTER.extensions).toEqual(['.fods', '.ods', '.xlsx']);
    expect(SPREADSHEET_ADAPTER.holdsTab({ kind: 'sheet' })).toBe(true);
    expect(SPREADSHEET_ADAPTER.holdsTab({ kind: 'diagram' })).toBe(false);
    expect(SPREADSHEET_ADAPTER.merges).toBe('its cells');
  });

  it('reads the extension from a recorded path under the link’s form', () => {
    const of = SPREADSHEET_ADAPTER.extensionFromPath;
    expect(of('a/Budget.fods', flat)).toBe('.fods');
    expect(of('a/Budget.fods', packaged)).toBe('.ods');
    expect(of('a/Budget.ODS', flat)).toBe('.fods');
    expect(of('a/Budget.xlsx', packaged)).toBe('.xlsx');
    expect(of('a/Budget.csv', flat)).toBeNull();
  });

  it('asks the workbook’s format for its extension, and its rev for the revision', async () => {
    for (const [format, link, extension] of [
      ['xlsx', flat, '.xlsx'],
      ['ods', flat, '.fods'],
      ['ods', packaged, '.ods'],
    ] as const) {
      const { ctx, asked } = contextOf(() =>
        Response.json({ workbook: { format }, rev: 3, sheets: [] }),
      );
      expect(await SPREADSHEET_ADAPTER.extensionOf(ctx, ref, link)).toBe(extension);
      expect(await SPREADSHEET_ADAPTER.revisionOf!(ctx, ref)).toBe(3);
      expect(asked.map((a) => a.path)).toEqual([
        '/documents/d%2F1/workbook?rows=0-0',
        '/documents/d%2F1/workbook?rows=0-0',
      ]);
    }
    const bare = contextOf(() => Response.json({ workbook: { format: 'ods' }, sheets: [] }));
    await expect(SPREADSHEET_ADAPTER.revisionOf!(bare.ctx, ref)).rejects.toMatchObject({
      status: 502,
      code: 'native_no_revision',
    });
  });

  it('reads the file’s bytes and the workbook rev its ETag names', async () => {
    const bytes = utf8('<office:document/>');
    const { ctx, asked } = contextOf(() => new Response(bytes, { headers: { ETag: tabEtag(12) } }));
    expect(await SPREADSHEET_ADAPTER.read(ctx, ref, '.fods')).toEqual({ bytes, rev: 12 });
    expect(asked.map((a) => a.path)).toEqual(['/documents/d%2F1/workbook/file?format=fods']);
  });

  it('throws the api’s refusal as an ApiError, and a file without a revision as one too', async () => {
    const refused = contextOf(() => Response.json({ error: 'document_trashed' }, { status: 410 }));
    await expect(SPREADSHEET_ADAPTER.read(refused.ctx, ref, '.xlsx')).rejects.toMatchObject({
      status: 410,
      code: 'document_trashed',
    });
    const failure = SPREADSHEET_ADAPTER.read(contextOf(() => new Response('x')).ctx, ref, '.ods');
    await expect(failure).rejects.toBeInstanceOf(ApiError);
    await expect(failure).rejects.toMatchObject({ status: 502, code: 'native_no_revision' });
  });

  it('reads a file’s rows as text for how alike two files are, none when it does not read', async () => {
    expect(await SPREADSHEET_ADAPTER.textOf(fods([['Tea', '3'], ['Milk']]), '.fods')).toEqual([
      'Tea\t3',
      'Milk',
    ]);
    expect(await SPREADSHEET_ADAPTER.textOf(utf8('<not xml'), '.fods')).toBeNull();
  });

  it('adopts a .fods of ODF XML and a .ods or .xlsx package, within the size a spreadsheet opens', () => {
    const adopts = (path: string, bytes: Uint8Array | null) =>
      SPREADSHEET_ADAPTER.adopts({ path, bytes });
    const xml = utf8('<?xml version="1.0"?>\n<office:document office:version="1.3">');
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2]);
    expect(adopts('a/Budget.fods', xml)).toBe(true);
    expect(adopts('Budget.ods', zip)).toBe(true);
    expect(adopts('Budget.XLSX', zip)).toBe(true);
    expect(adopts('Budget.fods', zip)).toBe(false);
    expect(adopts('Budget.ods', xml)).toBe(false);
    expect(adopts('Budget.csv', xml)).toBe(false);
    expect(adopts('Budget.ods', null)).toBe(false);
    const huge = new Uint8Array(SPREADSHEET_FILE_BYTES_MAX + 1);
    huge.set(zip);
    expect(adopts('Budget.xlsx', huge)).toBe(false);
  });

  it('opens an adopted file in its folder as File › Open does, or answers the reader’s words', async () => {
    const { ctx, asked } = contextOf(() => Response.json({}));
    const made = await SPREADSHEET_ADAPTER.adopt(ctx, {
      fileName: 'Budget.fods',
      name: 'Budget',
      bytes: fods([['Tea']]),
      placement: { teamId: null, folderId: 'f-1' },
    });
    expect(made).toMatchObject({
      ok: true,
      documentId: expect.any(String),
      tabId: expect.any(String),
    });
    expect(asked[0]).toMatchObject({
      method: 'POST',
      path: '/documents',
      body: {
        name: 'Budget',
        folderId: 'f-1',
        teamId: null,
        tabs: [{ kind: 'sheet', name: 'Data' }],
      },
    });
    const broken = await SPREADSHEET_ADAPTER.adopt(ctx, {
      fileName: 'Budget.ods',
      name: 'Budget',
      bytes: utf8('not a zip'),
      placement: { teamId: null, folderId: 'f-1' },
    });
    expect(broken).toEqual({ ok: false, message: expect.any(String) });
  });

  it('replaces the sheets with a file sent whole, refusing a stale one and naming a refusal', async () => {
    const send = { bytes: fods([['Coffee']]), path: 'docs/Budget.fods', take: false, summary: 's' };
    const { ctx, asked, lines } = contextOf((a) => spreadsheetApi(a));
    expect(await SPREADSHEET_ADAPTER.sendWhole(ctx, ref, { ...send, baseRev: 4 })).toEqual({
      ok: true,
      threadsResolved: 0,
      threadsRemoved: 0,
      repliesRemoved: [],
      conflicts: [],
    });
    expect(
      asked.some((a) => a.method === 'POST' && a.path === '/documents/d%2F1/workbook/sheets'),
    ).toBe(true);
    expect(lines.some((l) => l.startsWith('[workbook] replaced'))).toBe(true);
    const stale = contextOf((a) => spreadsheetApi(a, 5));
    expect(await SPREADSHEET_ADAPTER.sendWhole(stale.ctx, ref, { ...send, baseRev: 4 })).toEqual({
      ok: false,
      stale: true,
    });
    const unread = contextOf((a) => spreadsheetApi(a));
    expect(
      await SPREADSHEET_ADAPTER.sendWhole(unread.ctx, ref, {
        ...send,
        bytes: utf8('x'),
        baseRev: null,
      }),
    ).toMatchObject({ ok: false, stale: false, status: 422 });
  });

  it('logs each line of the replacement’s report', async () => {
    // An OOXML spreadsheet replaced by an ODF file whose conversion is refused: the report says it kept its format.
    const { ctx, lines } = contextOf((a) =>
      a.path === '/documents/d%2F1/workbook?rows=0-0'
        ? Response.json({
            workbook: { format: 'xlsx' },
            rev: 4,
            sheets: [{ id: 's1', tabId: 't 1', title: 'Data' }],
          })
        : a.path.endsWith('/workbook/conversion')
          ? Response.json({ error: 'conversion_refused' }, { status: 409 })
          : spreadsheetApi(a),
    );
    const send = {
      bytes: fods([['Tea']]),
      path: 'Budget.fods',
      take: true,
      summary: 's',
      baseRev: null,
    };
    expect(await SPREADSHEET_ADAPTER.sendWhole(ctx, ref, send)).toMatchObject({ ok: true });
    expect(
      lines.some((l) => l.startsWith('native-replaced d/1 The spreadsheet kept its xlsx format')),
    ).toBe(true);
  });

  it('merges a file changed on both sides by its cells, or answers the refusal', async () => {
    const { ctx, asked } = contextOf((a) => spreadsheetApi(a));
    const merge = {
      bytes: fods([['Cocoa']]),
      base: fods([['Coffee']]),
      path: 'docs/Budget.fods',
      summary: 'From docs/Budget.fods',
    };
    expect(await SPREADSHEET_ADAPTER.merge!(ctx, ref, merge)).toEqual({
      ok: true,
      conflicts: [{ at: 'Data!A1', kind: 'cell' }],
      unapplied: [],
      baseless: false,
      threadsResolved: 0,
      repliesRemoved: [],
    });
    expect(asked.at(-1)).toMatchObject({
      method: 'POST',
      path: '/documents/d%2F1/sheets/s1/changesets',
      body: { rev: 9, strict: true, summary: 'From docs/Budget.fods' },
    });
    const baseless = contextOf((a) => spreadsheetApi(a));
    expect(
      await SPREADSHEET_ADAPTER.merge!(baseless.ctx, ref, { ...merge, base: null }),
    ).toMatchObject({
      ok: true,
      baseless: true,
    });
    const unread = contextOf((a) => spreadsheetApi(a));
    expect(
      await SPREADSHEET_ADAPTER.merge!(unread.ctx, ref, { ...merge, bytes: utf8('x') }),
    ).toEqual({
      ok: false,
      status: 422,
      message: expect.any(String),
    });
  });
});
