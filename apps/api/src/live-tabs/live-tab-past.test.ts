// docs/specs/006-document/kinds-outside-the-canvas.md "What a reader receives of the past": nobody receives what was
// deleted unless they may see the version history, and a copy never holds it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { VersionSnapshots } from '@livedoc/live-updates';
import { Mark, PageName, PdfLiveChanges, PdfThreads, PdfVersions } from '@livedoc/pdf-documents';
import { base64OfBytes, LiveThreads, TextDocumentState } from '@livedoc/text-documents';
import { testFilesBucket } from '../blob-store/test-files-bucket';
import { createShareLink } from '../db/share';
import { PDF_LIVE_TAB } from '../pdf-documents/pdf-live-tab';
import { storeBlob } from '../pdf-documents/pdf-room-test-kit';
import { handleDocuments } from '../routes/documents';
import { makeTestRouteContext } from '../routes/test-route-context';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { TEXT_DOCUMENT_LIVE_TAB } from '../text-documents/text-document-live-tab';
import type { LiveTabKind } from './live-tab-kind';
import { CLEARED_STATES_MAX_BYTES, readLiveTabFor } from './live-tab-past';
import { appendLiveTabUpdate, readLiveTabState } from './live-tab-store';

const ADA = { key: 'k-ada', name: 'Ada', colour: '#0284c7' };
const WORDS = 'DELETED WORDS';
const REMARK = 'DELETED REMARK';
const NUMBER = 'DELETED NUMBER';
const PDF = Uint8Array.from(new TextEncoder().encode('%PDF-1.7\nsmall\n%%EOF\n'));

type Doc = ReturnType<typeof PdfLiveChanges.load>;
/** A text's stretch, as far as these tests write in it. */
type Run = {
  insert: (at: number, text: string) => void;
  delete: (at: number, length: number) => void;
};

let db: SqliteD1;

const call = (
  method: string,
  path: string,
  { code, body }: { code?: string; body?: unknown } = {},
) =>
  handleDocuments(
    makeTestRouteContext(method, path, {
      env: db.env,
      owner: code ? 'visitor' : 'owner',
      ...(code ? { headers: { 'X-Share-Code': code } } : {}),
      ...(body === undefined ? {} : { body }),
    }),
  );

const bytesOf = async (response: Response) => new Uint8Array(await response.arrayBuffer());

/** Which of the deleted words the bytes hold. */
const held = (bytes: Uint8Array): string[] => {
  const text = new TextDecoder('latin1').decode(bytes);
  return [WORDS, REMARK, NUMBER].filter((words) => text.includes(words));
};

const vectorOf = (doc: Doc) => PdfLiveChanges.stateVectorOf(PdfLiveChanges.encode(doc));

/** A change to a live tab, stored as the room stores it: one update of the log. */
async function stored(kind: LiveTabKind, tabId: string, doc: Doc, change: () => void) {
  const before = vectorOf(doc);
  change();
  const update = PdfLiveChanges.since(PdfLiveChanges.encode(doc), before);
  await appendLiveTabUpdate(db.env, kind, tabId, update);
}

/** A text document whose second sentence, and the remark on it, were deleted. */
async function writtenText(): Promise<Doc> {
  await call('POST', '/api/documents', {
    body: {
      id: 'D',
      name: 'Report',
      tabs: [{ id: 't1', name: 'T', kind: 'text-document', format: 'odf', elements: [] }],
    },
  });
  const doc = TextDocumentState.load();
  const change = (act: () => void) => stored(TEXT_DOCUMENT_LIVE_TAB, 't1', doc, act);
  await change(() => TextDocumentState.replaceBody(doc, [{ text: 'Results are good. ' }]));
  const run = (TextDocumentState.body(doc).get(0) as unknown as { get: (i: number) => Run }).get(0);
  await change(() => run.insert(18, WORDS));
  await change(() =>
    LiveThreads.begin(
      doc,
      {
        id: 'th1',
        tab: 't.0',
        ...LiveThreads.anchorFor(run as never, 18, 24),
        quote: 'x',
        comment: { id: 'c1', text: REMARK, at: 1, author: ADA },
      },
      'test',
    ),
  );
  await change(() => doc.getMap('threads').delete('th1'));
  await change(() => run.delete(18, WORDS.length));
  await createShareLink(db.env, 'D', 'TEXTPART', 'participate');
  return doc;
}

const highlight = (id: string, text: string) =>
  Mark.highlight({
    ...{ id, page: PageName.ofObject(4), quads: [[72, 730, 300, 730, 72, 716, 300, 716]] as never },
    ...{ text, colour: '#fff3a3', opacity: 1, author: 'Ada', createdAt: 1 },
  })!;

/** A PDF document whose field was emptied, whose mark went, and whose thread on it was deleted. */
async function markedPdf(): Promise<{ doc: Doc; marked: Uint8Array }> {
  db.env.FILES = testFilesBucket();
  const blob: BlobKey = await storeBlob(db.env, PDF, 'owner');
  await call('POST', '/api/documents', {
    body: {
      id: 'P',
      name: 'Contract',
      tabs: [{ id: 'p1', name: 'C', kind: 'pdf', elements: [], blob, size: PDF.byteLength }],
    },
  });
  const doc = PdfLiveChanges.load();
  const change = (act: () => void) => stored(PDF_LIVE_TAB, 'p1', doc, act);
  await change(() => PdfLiveChanges.setStored(doc, { blob, pages: 1 }));
  await change(() => doc.getMap('fields').set('number', NUMBER));
  await change(() => PdfLiveChanges.addMark(doc, highlight('m1', WORDS)));
  await change(() =>
    PdfThreads.begin(doc, 'm1', { id: 'c1', text: REMARK, at: 1, author: ADA }, 'test'),
  );
  const { stateVector, deletions } = VersionSnapshots.stateOf(PdfLiveChanges.encode(doc));
  const marked = VersionSnapshots.encodedSnapshotOf(stateVector, [deletions]);
  await change(() => {
    doc.getMap('fields').delete('number');
    PdfThreads.remove(doc, 'm1', 'c1', 'test');
    PdfLiveChanges.removeMark(doc, 'm1');
  });
  await createShareLink(db.env, 'P', 'PDFVIEW', 'view');
  await createShareLink(db.env, 'P', 'PDFPART', 'participate');
  return { doc, marked };
}

const TEXT_STATE = '/api/documents/D/text-documents/t1/state';
const PDF_STATE = '/api/documents/P/pdf-documents/p1/state';

beforeEach(() => {
  db = sqliteD1();
  for (const level of ['info', 'log', 'warn'] as const)
    vi.spyOn(console, level).mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('a text document’s state', () => {
  it('holds nothing deleted for a Participant, and everything for an Editor', async () => {
    const doc = await writtenText();

    const part = await call('GET', TEXT_STATE, { code: 'TEXTPART' });
    const state = await bytesOf(part);

    expect(held(state)).toEqual([]);
    expect(TextDocumentState.paragraphs(TextDocumentState.load([state]))[0]!.text).toBe(
      'Results are good. ',
    );
    // The vector is the room's own: what the Participant writes goes on from it.
    expect(part.headers.get('X-State-Vector')).toBe(base64OfBytes(vectorOf(doc)));
    expect(held(await bytesOf(await call('GET', TEXT_STATE)))).toEqual([WORDS, REMARK]);
  });

  it('holds nothing deleted in a catch-up either', async () => {
    await writtenText();
    const since = encodeURIComponent(base64OfBytes(vectorOf(TextDocumentState.load())));
    const path = `${TEXT_STATE}?since=${since}`;

    expect(held(await bytesOf(await call('GET', path)))).toEqual([WORDS, REMARK]);
    expect(held(await bytesOf(await call('GET', path, { code: 'TEXTPART' })))).toEqual([]);
  });
});

describe('a PDF document’s state', () => {
  it('holds nothing deleted for a Viewer, who sees no versions', async () => {
    await markedPdf();

    expect(held(await bytesOf(await call('GET', PDF_STATE, { code: 'PDFVIEW' })))).toEqual([]);
    expect(held(await bytesOf(await call('GET', PDF_STATE)))).toEqual([WORDS, REMARK, NUMBER]);
  });

  it('holds what the versions show for a Participant, and no deleted comment', async () => {
    const { marked } = await markedPdf();

    const state = await bytesOf(await call('GET', PDF_STATE, { code: 'PDFPART' }));
    const version = PdfVersions.versionDocument([state], marked);

    expect(held(state)).toEqual([WORDS, NUMBER]);
    expect(version.getMap('fields').toJSON()).toEqual({ number: NUMBER });
    expect([...PdfLiveChanges.marks(version)].length).toBe(1);
  });
});

describe('a cleared state', () => {
  const read = (tabId = 't1') =>
    readLiveTabFor(db.env, TEXT_DOCUMENT_LIVE_TAB, tabId, 'participate');

  it('is made once while its tab does not change, and again once it does', async () => {
    const doc = await writtenText();
    const clear = vi.spyOn(TEXT_DOCUMENT_LIVE_TAB.state.past, 'cleared');

    const first = await read();
    expect((await read()).state).toBe(first.state);
    expect(clear).toHaveBeenCalledTimes(1);

    await stored(TEXT_DOCUMENT_LIVE_TAB, 't1', doc, () =>
      TextDocumentState.replaceBody(doc, [{ text: 'Anew' }]),
    );
    const again = await read();
    expect(clear).toHaveBeenCalledTimes(2);
    expect(again.rev).toBeGreaterThan(first.rev);
    expect(TextDocumentState.paragraphs(TextDocumentState.load([again.state]))[0]!.text).toBe(
      'Anew',
    );
  });

  it('gives way to the next once the room keeps too many bytes of them, and is not kept when too large', async () => {
    await writtenText();
    const size = (bytes: number) =>
      vi
        .spyOn(TEXT_DOCUMENT_LIVE_TAB.state.past, 'cleared')
        .mockImplementationOnce(() => new Uint8Array(bytes));
    const clear = size(CLEARED_STATES_MAX_BYTES);
    await read('a');
    await read('a');
    expect(clear).toHaveBeenCalledTimes(1);
    size(1);
    await read('b');
    size(CLEARED_STATES_MAX_BYTES + 1);
    await read('a');
    size(2);
    expect((await read('a')).state.byteLength).toBe(2);
    expect((await read('b')).state.byteLength).toBe(1);
  });
});

describe('a copy', () => {
  /** The state of the first tab of a document, as the room stores it. */
  const stateOf = async (kind: LiveTabKind, documentId: string) => {
    const row = db.sql
      .prepare('SELECT tab_id AS id FROM document_tabs WHERE document_id = ?')
      .get(documentId) as { id: string };
    return readLiveTabState(db.env, kind, row.id);
  };

  it.each([
    ['with both boxes ticked', { comments: true, resolved: true }],
    ['without a choice', {}],
  ])('made by the api %s holds nothing deleted', async (_, body) => {
    await writtenText();
    await markedPdf();
    for (const [kind, id] of [
      [TEXT_DOCUMENT_LIVE_TAB, 'D'],
      [PDF_LIVE_TAB, 'P'],
    ] as const) {
      const made = await call('POST', `/api/documents/${id}/copy`, { body });
      const { document } = await made.json<{ document: { id: string } }>();
      const state = await stateOf(kind, document.id);
      expect(state.byteLength).toBeGreaterThan(20);
      expect(held(state)).toEqual([]);
    }
  });

  it('made by a page, which sends the whole state it holds, starts without what was deleted', async () => {
    const doc = await writtenText();
    const { doc: changes } = await markedPdf();
    const blob = PdfLiveChanges.stored(changes)!.blob;

    const made = await call('POST', '/api/documents', {
      body: {
        id: 'C',
        name: 'Report copy',
        tabs: [
          { id: 'c1', name: 'T', kind: 'text-document', format: 'odf', elements: [] },
          { id: 'c2', name: 'C', kind: 'pdf', elements: [], blob, size: PDF.byteLength },
        ],
        textDocuments: [{ tabId: 'c1', state: base64OfBytes(TextDocumentState.encode(doc)) }],
        pdfDocuments: [{ tabId: 'c2', state: base64OfBytes(PdfLiveChanges.encode(changes)) }],
      },
    });

    expect(made.status).toBe(201);
    const text = await readLiveTabState(db.env, TEXT_DOCUMENT_LIVE_TAB, 'c1');
    expect(held(text)).toEqual([]);
    expect(TextDocumentState.paragraphs(TextDocumentState.load([text]))[0]!.text).toBe(
      'Results are good. ',
    );
    const pdf = await readLiveTabState(db.env, PDF_LIVE_TAB, 'c2');
    expect(held(pdf)).toEqual([]);
    expect(PdfLiveChanges.stored(PdfLiveChanges.load([pdf]))?.blob).toBe(blob);
  });
});
