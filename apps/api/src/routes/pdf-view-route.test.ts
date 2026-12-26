// docs/specs/035-pdf-documents/agents.md "What a view reads", "How each view reads": a PDF tab's views read in the
// Worker, the bake where live changes are, LiveDoc's marks from the live changes; every refusal by name; the tab's own
// views send a PDF tab here.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Mark, PDF_SERVER_READ_MAX_BYTES, PdfChange, PdfLiveChanges } from '@livedoc/pdf-documents';
import {
  FIXTURE_LINE,
  outlinePdf,
  protectedPdf,
  blankPagePdf,
  textPdf,
} from '@livedoc/pdf-documents/testing';
import { testFilesBucket } from '../blob-store/test-files-bucket';
import { appendLiveTabUpdate } from '../live-tabs/live-tab-store';
import { readPdfTabForAgent } from '../pdf-documents/pdf-agent-views';
import { makePdfDocument, storeBlob } from '../pdf-documents/pdf-room-test-kit';
import { PDF_LIVE_TAB } from '../pdf-documents/pdf-live-tab';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { handleDocuments } from './documents';
import { PDF_TAB_VIEWS_ELSEWHERE } from './document-views-route';
import { makeTestRouteContext } from './test-route-context';

let db: SqliteD1;

const view = (
  query: string,
  owner: string | null = 'ada',
  path = '/api/documents/D/pdf-documents/t1/view',
) => handleDocuments(makeTestRouteContext('GET', `${path}?${query}`, { env: db.env, owner }));

const errorOf = async (res: Response) =>
  `${res.status} ${(await res.json<{ error: string }>()).error}`;

async function pdfDocument(bytes: Uint8Array<ArrayBuffer>) {
  const key = await storeBlob(db.env, bytes);
  expect(await makePdfDocument(db.env, key, bytes.byteLength)).toBe(201);
}

beforeEach(() => {
  db = sqliteD1();
  db.env.FILES = testFilesBucket();
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('GET /documents/{id}/pdf-documents/{tabId}/view', () => {
  it('prints a view with its header, naming the live revision as its ETag', async () => {
    await pdfDocument(await textPdf(2));
    const res = await view('view=text&pages=2');
    expect(res.status).toBe(200);
    expect(res.headers.get('ETag')).toMatch(/\d/);
    const lines = (await res.text()).split('\n');
    expect(lines[0]).toMatch(/^pdf "Contract" · 2 pages · PDF \d\.\d · \d+ KB · rev \d+$/);
    expect(lines[1]).toBe('## Page 2');
    expect(lines[2]).toContain(FIXTURE_LINE);
    expect(console.info).toHaveBeenCalledWith(
      expect.stringMatching(/^\[pdf\] view name=text pages=2 chars=\d+/),
    );
  });

  it('reads the outline, and answers JSON when asked', async () => {
    await pdfDocument(outlinePdf());
    expect((await (await view('view=outline')).text()).split('\n')[1]).toBe('"Chapter 1" → page 1');
    const body = await (
      await view('view=outline&json=1')
    ).json<{ kind: string; outline: unknown[] }>();
    expect(body.kind).toBe('pdf');
    expect(body.outline.length).toBeGreaterThan(2);
  });

  it('reads LiveDoc’s marks from the live changes, over the bake', async () => {
    // One page, held in object 3: its name is p:3.
    await pdfDocument(blankPagePdf());
    const live = PdfLiveChanges.load();
    const mark = Mark.parse({
      id: 'mark-ada-1',
      page: 'p:3',
      kind: 'highlight',
      colour: '#ffd400',
      opacity: 1,
      author: 'Ada',
      createdAt: 1,
      modifiedAt: 1,
      quads: [[72, 720, 200, 720, 72, 700, 200, 700]],
      text: 'quick brown',
    });
    expect(mark).not.toBeNull();
    expect(PdfChange.apply(live, PdfChange.addMark(mark!))).toBeNull();
    await appendLiveTabUpdate(db.env, PDF_LIVE_TAB, 't1', PdfLiveChanges.encode(live));
    const text = await (await view('view=marks')).text();
    expect(text.split('\n')).toContain('mark Highlight · page 1 · "quick brown" · "Ada"');
  });

  it('refuses a view it does not know, a budget out of range and a find with nothing asked', async () => {
    await pdfDocument(await textPdf(1));
    expect(await errorOf(await view('view=graph'))).toBe('400 invalid_value');
    expect(await errorOf(await view('view=text&budget=0'))).toBe('400 invalid_value');
    expect(await errorOf(await view('view=text&door=web'))).toBe('400 invalid_value');
    expect(await errorOf(await view('view=find'))).toBe('400 invalid_value');
    expect(await errorOf(await view(`view=find&q=${'x'.repeat(201)}`))).toBe('400 invalid_value');
    expect(await errorOf(await view('view=text&pages=9'))).toBe('400 invalid_value');
  });

  it('refuses a protected file and one past what the server reads, by name', async () => {
    await pdfDocument(await protectedPdf({ userPassword: 'secret', ownerPassword: 'owner' }));
    expect(await errorOf(await view('view=text'))).toBe('422 pdf_protected');
    // The cap is the server's; a file one byte past a smaller cap stands in for one past 32 MiB.
    const size = (await textPdf(2)).byteLength;
    expect(await readPdfTabForAgent(db.env, 'D', 't1', 'network:test', size - 1)).toEqual({
      ok: false,
      refusal: 'pdf_too_large_for_server',
    });
    expect(PDF_SERVER_READ_MAX_BYTES).toBe(32 * 1024 * 1024);
  });

  it('answers a tab that is no PDF tab, and a caller who may not read the document', async () => {
    await pdfDocument(await textPdf(1));
    expect(
      await errorOf(await view('view=text', 'ada', '/api/documents/D/pdf-documents/t2/view')),
    ).toBe('404 pdf_not_found');
    expect((await view('view=text', 'mallory')).status).toBe(403);
  });

  it('sends a PDF tab’s tab views here', async () => {
    await pdfDocument(await textPdf(1));
    const res = await handleDocuments(
      makeTestRouteContext('GET', '/api/documents/D/tabs/t1?view=outline', {
        env: db.env,
        owner: 'ada',
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_value', message: PDF_TAB_VIEWS_ELSEWHERE });
  });
});

describe('GET /documents/{id}/pdf-documents/{tabId}/preview', () => {
  const preview = (query: string, owner: string | null = 'ada') =>
    handleDocuments(
      makeTestRouteContext('GET', `/api/documents/D/pdf-documents/t1/preview?${query}`, {
        env: db.env,
        owner,
      }),
    );

  it('draws a page as a PNG at the width asked, naming the page count and the revision', async () => {
    await pdfDocument(await textPdf(2));
    const res = await preview('page=2&width=200');
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('image/png');
    expect(res.headers.get('X-Page-Count')).toBe('2');
    expect(res.headers.get('ETag')).toMatch(/\d/);
    const png = new Uint8Array(await res.arrayBuffer());
    expect(new DataView(png.buffer).getUint32(16)).toBe(200);
    expect(console.info).toHaveBeenCalledWith(
      expect.stringMatching(/^\[pdf\] preview page=2 width=200 bytes=\d+/),
    );
    expect((await preview('')).status).toBe(200);
  });

  it('refuses a page or a width it cannot draw, and a page past the file with the count', async () => {
    await pdfDocument(await textPdf(2));
    expect(await errorOf(await preview('page=0'))).toBe('400 invalid_value');
    expect(await errorOf(await preview('page=1&width=99999'))).toBe('400 invalid_value');
    const past = await preview('page=3');
    expect([past.status, await past.json()]).toEqual([404, { error: 'page_not_found', pages: 2 }]);
  });

  it('refuses a protected file, a tab that is none, and a caller who may not read', async () => {
    await pdfDocument(await protectedPdf({ userPassword: 'secret', ownerPassword: 'owner' }));
    expect(await errorOf(await preview('page=1'))).toBe('422 pdf_protected');
    expect((await preview('page=1', 'mallory')).status).toBe(403);
    const none = await handleDocuments(
      makeTestRouteContext('GET', '/api/documents/D/pdf-documents/t2/preview?page=1', {
        env: db.env,
        owner: 'ada',
      }),
    );
    expect(await errorOf(none)).toBe('404 pdf_not_found');
    const missing = await handleDocuments(
      makeTestRouteContext('GET', '/api/documents/Z/pdf-documents/t1/preview?page=1', {
        env: db.env,
        owner: 'ada',
      }),
    );
    expect(missing.status).toBe(404);
  });
});
