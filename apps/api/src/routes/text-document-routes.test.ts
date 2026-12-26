import { readFileSync } from 'node:fs';
import { documentRoom } from '../document-room/document-client';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tabEtag, TEXT_DOCUMENT_CONVERSION_LOSSES_HEADER } from '@livedoc/api-schema';
import {
  Body,
  readTextDocumentFile,
  TextDocument,
  TextDocumentState,
  TEXT_DOCUMENT_CHUNK_BYTES,
  TEXT_DOCUMENT_MAX_CHARS,
  TEXT_DOCUMENT_UPDATE_MAX_BYTES,
  writeTextDocumentFile,
  type TextDocumentFileType,
} from '@livedoc/text-documents';

import { SERVER_PACKAGE_BUDGETS } from '@livedoc/office-packages';
import { writeTestZip } from '@livedoc/office-packages/testing';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { base64OfBytes } from '@livedoc/text-documents';
import {
  appendLiveTabUpdate,
  compactLiveTab,
  chunksOf,
  storedUpdates as storedOf,
} from '../live-tabs/live-tab-store';
import { TEXT_DOCUMENT_LIVE_TAB } from '../text-documents/text-document-live-tab';
import { makeTestRouteContext } from './test-route-context';
import { RoomLiveTabs } from '../live-tabs/room-live-tabs';
import { answerInternal, type InternalRoom } from '../room-internal';

const storedUpdates = (env: Parameters<typeof storedOf>[0], tabId: string) =>
  storedOf(env, TEXT_DOCUMENT_LIVE_TAB, tabId);

/** A file of these paragraphs, in the format its type is. */
function fileOf(body: Body, type: TextDocumentFileType = 'odt'): Uint8Array {
  const format = type === 'docx' ? 'ooxml' : 'odf';
  const written = writeTextDocumentFile(
    TextDocument.fromTexts(
      body.map((p) => p.text),
      { format },
    ),
    type,
  );
  return written.bytes;
}

/** The paragraphs a downloaded file holds. */
async function bodyOfFile(res: Response): Promise<Body | undefined> {
  const read = await readTextDocumentFile(new Uint8Array(await res.arrayBuffer()));
  return read.ok ? Body.of(...TextDocument.paragraphTexts(read.document)) : undefined;
}
import { handleDocuments } from './documents';
import { listDocumentsByOwner } from '../db/documents';
import { SUMMARY_REFRESH_RUN, sweepSummaryRefresh } from '../summary-refresh/summary-refresh-sweep';
import type { Env } from '../types';
import { fileNameOf } from './text-document-routes';

// docs/specs/034-text-documents/files-and-print.md "Opening" and "Downloading";
// docs/specs/034-text-documents/live-editing-and-storage.md "Storage".

const textTab = { id: 't1', name: 'Report', kind: 'text-document', format: 'odf', elements: [] };

function call(db: SqliteD1, method: string, path: string, body?: unknown) {
  return handleDocuments(
    makeTestRouteContext(method, path, { env: db.env, owner: 'owner', ...(body ? { body } : {}) }),
  );
}

async function create(
  db: SqliteD1,
  extra: Record<string, unknown> = {},
  tabs: unknown[] = [textTab],
) {
  return call(db, 'POST', '/api/documents', { id: 'D', name: 'Q3 report', tabs, ...extra });
}

const bodyOfState = async (res: Response) =>
  TextDocumentState.paragraphs(TextDocumentState.load([new Uint8Array(await res.arrayBuffer())]));

describe('a text document opened from a file', () => {
  it('holds the file body, and downloads it again as the same file', async () => {
    const db = sqliteD1();
    const body = Body.of('First paragraph', '  spaced  out ', 'tab\there');
    const file = base64OfBytes(fileOf(body));
    expect((await create(db, { textDocuments: [{ tabId: 't1', file }] })).status).toBe(201);

    const state = await call(db, 'GET', '/api/documents/D/text-documents/t1/state');
    expect(state.status).toBe(200);
    expect(state.headers.get('Content-Type')).toBe('application/octet-stream');
    expect(await bodyOfState(state)).toEqual(body);

    const download = await call(db, 'GET', '/api/documents/D/text-documents/t1/file?type=odt');
    expect(download.headers.get('Content-Disposition')).toBe(
      'attachment; filename="Q3 report.odt"',
    );
    expect(await bodyOfFile(download)).toEqual(body);
    const flat = await call(db, 'GET', '/api/documents/D/text-documents/t1/file?type=fodt');
    expect(await bodyOfFile(flat)).toEqual(body);
  });

  // live-editing-and-storage.md "The layout": the whole model lives in the room, so a file's formatting, lists,
  // styles and kept content leave as they arrived; its title is the document's name.
  it("keeps the file's formatting and kept content through the room, both formats", async () => {
    for (const [name, format] of [
      ['features.odt', 'odf'],
      ['features.docx', 'ooxml'],
    ] as const) {
      const db = sqliteD1();
      const bytes = new Uint8Array(
        readFileSync(
          join(import.meta.dirname, '../../../../packages/text-documents/corpus/libreoffice', name),
        ),
      );
      const arrived = await readTextDocumentFile(bytes);
      if (!arrived.ok) throw new Error('fixture');
      const file = base64OfBytes(bytes);
      const tab = { ...textTab, format };
      expect((await create(db, { textDocuments: [{ tabId: 't1', file }] }, [tab])).status).toBe(
        201,
      );
      const type = format === 'odf' ? 'odt' : 'docx';
      const download = await call(
        db,
        'GET',
        `/api/documents/D/text-documents/t1/file?type=${type}`,
      );
      const left = await readTextDocumentFile(new Uint8Array(await download.arrayBuffer()));
      if (!left.ok) throw new Error('download');
      expect(left.document.body).toEqual(arrived.document.body);
      expect(left.document.styles).toEqual(arrived.document.styles);
      expect(left.document.lists).toEqual(arrived.document.lists);
      expect(left.document.metadata.title).toBe('Q3 report');
    }
  });

  it('starts a text document made without a file from the seed', async () => {
    const db = sqliteD1();
    await create(db);
    const state = await call(db, 'GET', '/api/documents/D/text-documents/t1/state');
    expect(await bodyOfState(state)).toEqual(Body.of(''));
  });

  it('holds a Word file in an OOXML tab, and leaves it as one (C1)', async () => {
    const db = sqliteD1();
    const tab = { ...textTab, format: 'ooxml' };
    const file = base64OfBytes(fileOf(Body.of('Word', 'file'), 'docx'));
    expect((await create(db, { textDocuments: [{ tabId: 't1', file }] }, [tab])).status).toBe(201);
    const download = await call(db, 'GET', '/api/documents/D/text-documents/t1/file?type=docx');
    expect(download.status).toBe(200);
    expect(await bodyOfFile(download)).toEqual(Body.of('Word', 'file'));
    // The other format is a converted copy; the tab stays OOXML.
    const odt = await call(db, 'GET', '/api/documents/D/text-documents/t1/file?type=odt');
    expect(odt.status).toBe(200);
    const read = await readTextDocumentFile(new Uint8Array(await odt.arrayBuffer()));
    expect(read.ok && read.document.format).toBe('odf');
    const again = await call(db, 'GET', '/api/documents/D/text-documents/t1/file?type=docx');
    expect(await bodyOfFile(again)).toEqual(Body.of('Word', 'file'));
  });

  it('refuses a Word file for a tab held in ODF, never changing its format', async () => {
    const db = sqliteD1();
    const file = base64OfBytes(fileOf(Body.of('Word'), 'docx'));
    const res = await create(db, { textDocuments: [{ tabId: 't1', file }] });
    expect(res.status).toBe(415);
    expect(await res.json()).toEqual({ error: 'package_wrong_type' });
  });

  it('reads a flat file too', async () => {
    const db = sqliteD1();
    const file = base64OfBytes(fileOf(Body.of('Flat'), 'fodt'));
    await create(db, { textDocuments: [{ tabId: 't1', file }] });
    const state = await call(db, 'GET', '/api/documents/D/text-documents/t1/state');
    expect(await bodyOfState(state)).toEqual(Body.of('Flat'));
  });

  it('refuses a file that is not one, by the package rejection, and makes nothing', async () => {
    const db = sqliteD1();
    const doctype = base64OfBytes(new TextEncoder().encode('<!DOCTYPE x><x/>'));
    const res = await create(db, { textDocuments: [{ tabId: 't1', file: doctype }] });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'xml_doctype_refused' });
    expect((await call(db, 'GET', '/api/documents/D/text-documents/t1/state')).status).toBe(404);
  });

  it('refuses a small file whose markup would fill the memory of a server', async () => {
    const paragraphs = '<w:p/>'.repeat(SERVER_PACKAGE_BUDGETS.elements + 1);
    const sent = async (file: Uint8Array, more: object = {}) => {
      const textDocuments = [{ tabId: 't1', file: base64OfBytes(file), ...more }];
      const res = await create(sqliteD1(), { textDocuments });
      return `${res.status} ${(await res.json<{ error: string }>()).error}`;
    };
    const text = (written: string) => new TextEncoder().encode(written);
    const packed = writeTestZip([
      { name: '[Content_Types].xml', data: '<Types/>' },
      {
        name: 'word/document.xml',
        data: `<w:document>${paragraphs}</w:document>`,
        method: 'deflate',
      },
    ]);
    expect(packed.byteLength).toBeLessThan(10_000);
    expect(await sent(packed)).toBe('413 package_too_large');
    expect(await sent(text(`<?xml version="1.0"?><x>${paragraphs}</x>`))).toBe(
      '413 document_too_large',
    );
    expect(await sent(text('\n'.repeat(60_000)), { type: 'txt' })).toBe('413 document_too_large');
  });

  it('answers a spreadsheet with 415', async () => {
    const db = sqliteD1();
    const sheet = `<office:document xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" office:mimetype="application/vnd.oasis.opendocument.spreadsheet"/>`;
    const res = await create(db, {
      textDocuments: [{ tabId: 't1', file: base64OfBytes(new TextEncoder().encode(sheet)) }],
    });
    expect(res.status).toBe(415);
  });

  // live-editing-and-storage.md "Copies": a Duplicate seeds the copy with each state, a big one folded into chunks.
  it('holds a state a copy seeds it with, and refuses one that is no update', async () => {
    const db = sqliteD1();
    const big = Array.from({ length: TEXT_DOCUMENT_CHUNK_BYTES / 5 }, (_, i) =>
      (i * 7919).toString(36).padStart(6, '0'),
    ).join('');
    const state = base64OfBytes(TextDocumentState.fromBody(Body.of('Copied', big)));
    expect((await create(db, { textDocuments: [{ tabId: 't1', state }] })).status).toBe(201);
    const res = await call(db, 'GET', '/api/documents/D/text-documents/t1/state');
    expect(await bodyOfState(res)).toEqual(Body.of('Copied', big));
    const refused = await create(sqliteD1(), {
      textDocuments: [{ tabId: 't1', state: base64OfBytes(Uint8Array.of(9, 9, 9)) }],
    });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ error: 'text_document_seed_invalid' });
  });

  // files-and-print.md "Import report": the room keeps what reading the file dropped in the document itself.
  it('keeps what an import dropped in the state, and nothing for a file that dropped nothing', async () => {
    const db = sqliteD1();
    const html = base64OfBytes(
      new TextEncoder().encode('<p>Web</p><script>x()</script><iframe></iframe>'),
    );
    expect(
      (await create(db, { textDocuments: [{ tabId: 't1', file: html, type: 'html' }] })).status,
    ).toBe(201);
    const res = await call(db, 'GET', '/api/documents/D/text-documents/t1/state');
    const report = TextDocumentState.report(
      TextDocumentState.load([new Uint8Array(await res.arrayBuffer())]),
    );
    expect(report.imported).toEqual({
      type: 'html',
      dropped: [{ reason: 'active-content', count: 2, names: ['script', 'iframe'], nameCount: 2 }],
      kept: null,
    });
    const plain = sqliteD1();
    const txt = base64OfBytes(new TextEncoder().encode('a\nb'));
    expect(
      (await create(plain, { textDocuments: [{ tabId: 't1', file: txt, type: 'txt' }] })).status,
    ).toBe(201);
    const read = await call(plain, 'GET', '/api/documents/D/text-documents/t1/state');
    expect(
      TextDocumentState.report(TextDocumentState.load([new Uint8Array(await read.arrayBuffer())]))
        .imported,
    ).toBeNull();
  });

  // files-and-print.md "Opening": Plain Text, Markdown and HTML are imported, born in ODF.
  it('imports Plain Text, Markdown, HTML and Rich Text into an ODF text document, and refuses one into Word', async () => {
    const db = sqliteD1();
    const md = base64OfBytes(new TextEncoder().encode('# Plan\n\n- one\n- two'));
    expect(
      (await create(db, { textDocuments: [{ tabId: 't1', file: md, type: 'md' }] })).status,
    ).toBe(201);
    const state = await call(db, 'GET', '/api/documents/D/text-documents/t1/state');
    expect((await bodyOfState(state)).map((p) => p.text)).toEqual(['Plan', 'one', 'two']);
    const html = base64OfBytes(new TextEncoder().encode('<h1>Web</h1><script>x()</script>'));
    const page = sqliteD1();
    expect(
      (await create(page, { textDocuments: [{ tabId: 't1', file: html, type: 'html' }] })).status,
    ).toBe(201);
    const read = await call(page, 'GET', '/api/documents/D/text-documents/t1/state');
    expect((await bodyOfState(read)).map((p) => p.text)).toEqual(['Web']);
    const rtf = base64OfBytes(new TextEncoder().encode('{\\rtf1\\ansi Rich\\par}'));
    const rich = sqliteD1();
    expect(
      (await create(rich, { textDocuments: [{ tabId: 't1', file: rtf, type: 'rtf' }] })).status,
    ).toBe(201);
    const richState = await call(rich, 'GET', '/api/documents/D/text-documents/t1/state');
    expect((await bodyOfState(richState)).map((p) => p.text)).toEqual(['Rich']);
    const txt = base64OfBytes(new TextEncoder().encode('a\nb'));
    const word = { ...textTab, format: 'ooxml' };
    const refused = await create(
      sqliteD1(),
      { textDocuments: [{ tabId: 't1', file: txt, type: 'txt' }] },
      [word],
    );
    expect(refused.status).toBe(400);
    const binary = base64OfBytes(new Uint8Array([0x50, 0x4b, 0, 0]));
    const wrong = await create(sqliteD1(), {
      textDocuments: [{ tabId: 't1', file: binary, type: 'txt' }],
    });
    expect(wrong.status).toBe(415);
  });

  it('refuses seeds that do not name one of the request’s text document tabs', async () => {
    const file = base64OfBytes(fileOf(Body.of('a')));
    for (const textDocuments of [
      'nope',
      [{ tabId: 'other', file }],
      [
        { tabId: 't1', file },
        { tabId: 't1', file },
      ],
      [{ tabId: 't1', file: 7 }],
      [{ tabId: 't1', file: '***' }],
      [null],
      [{ tabId: 't1', file, type: 'pdf' }],
    ]) {
      const res = await create(sqliteD1(), { textDocuments });
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: 'text_document_seed_invalid' });
    }
  });
});

describe('the text document doors', () => {
  it('are a text document tab’s alone', async () => {
    const db = sqliteD1();
    await create(db, {}, [textTab, { id: 'c', name: 'Canvas', elements: [] }]);
    expect((await call(db, 'GET', '/api/documents/D/text-documents/c/state')).status).toBe(404);
    expect((await call(db, 'GET', '/api/documents/D/text-documents/zz/file')).status).toBe(404);
    expect((await call(db, 'GET', '/api/documents/X/text-documents/t1/state')).status).toBe(404);
  });

  // files-and-print.md "Downloading": the other format is a converted copy, its losses counted; the tab keeps its own.
  it('write the other format as a converted copy, and name an unknown file', async () => {
    const db = sqliteD1();
    await create(db);
    const unknown = await call(db, 'GET', '/api/documents/D/text-documents/t1/file?type=pdf');
    expect(await unknown.json()).toEqual({ error: 'file_type_unknown' });
    const own = await call(db, 'GET', '/api/documents/D/text-documents/t1/file');
    expect(own.status).toBe(200);
    expect(own.headers.get(TEXT_DOCUMENT_CONVERSION_LOSSES_HEADER)).toBe('0');
    const docx = await call(db, 'GET', '/api/documents/D/text-documents/t1/file?type=docx');
    expect(docx.status).toBe(200);
    expect(docx.headers.get('Content-Disposition')).toMatch(/\.docx"$/);
    expect(docx.headers.get(TEXT_DOCUMENT_CONVERSION_LOSSES_HEADER)).toBe('0');
    const read = await readTextDocumentFile(new Uint8Array(await docx.arrayBuffer()));
    expect(read.ok && read.document.format).toBe('ooxml');
  });

  // files-and-print.md "Downloading": Plain Text and Markdown written from the state, named after the document.
  it('write Plain Text and Markdown from the state', async () => {
    const db = sqliteD1();
    const file = base64OfBytes(fileOf(Body.of('First', '# second')));
    await create(db, { textDocuments: [{ tabId: 't1', file }] });
    const txt = await call(db, 'GET', '/api/documents/D/text-documents/t1/file?type=txt');
    expect(txt.status).toBe(200);
    expect(txt.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
    expect(txt.headers.get('Content-Disposition')).toMatch(/\.txt"$/);
    const text = await txt.text();
    const md = await call(db, 'GET', '/api/documents/D/text-documents/t1/file?type=md');
    expect(md.headers.get('Content-Type')).toBe('text/markdown; charset=utf-8');
    expect(md.headers.get('Content-Disposition')).toBe('attachment; filename="Q3 report.md"');
    expect(text).toBe('First\n# second\n');
    expect(await md.text()).toBe('First\n\n\\# second\n');
  });

  // docs/specs/013-workspace/copy-out.md: a download is copying out, refused below Editor while the setting is off.
  it('refuse a Viewer and a Participant a file while copying out is off, never the owner', async () => {
    const db = sqliteD1();
    await create(db);
    db.sql.exec(
      "INSERT INTO share_links (code, document_id, role, level, tab_id, created_at) VALUES ('VIEW1', 'D', 'view', 'view', NULL, 1), ('PART1', 'D', 'view', 'participate', NULL, 1);",
    );
    const as = (code: string) =>
      handleDocuments(
        makeTestRouteContext('GET', '/api/documents/D/text-documents/t1/file?type=txt', {
          env: db.env,
          owner: `v-${code}`,
          headers: { 'X-Share-Code': code },
        }),
      );
    expect((await as('VIEW1')).status).not.toBe(403);
    db.sql.exec("UPDATE documents SET viewers_copy_out = 0 WHERE id = 'D'");
    for (const code of ['VIEW1', 'PART1']) {
      const res = await as(code);
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ error: 'copy_out_closed' });
    }
    expect((await call(db, 'GET', '/api/documents/D/text-documents/t1/file?type=txt')).status).toBe(
      200,
    );
  });

  it('refuse a caller without access', async () => {
    const db = sqliteD1();
    await create(db);
    const res = await handleDocuments(
      makeTestRouteContext('GET', '/api/documents/D/text-documents/t1/state', {
        env: db.env,
        owner: 'stranger',
      }),
    );
    expect(res.status).toBe(403);
  });

  it('names a download after the document, safely', () => {
    expect(fileNameOf('a/b: "c"', 'odt')).toBe('a b c.odt');
    expect(fileNameOf('   ', 'fodt')).toBe('Untitled.fodt');
  });
});

describe('the stored state', () => {
  it('folds the log into chunks under the row cap, keeping the state', async () => {
    const db = sqliteD1();
    await create(db);
    await appendLiveTabUpdate(
      db.env,
      TEXT_DOCUMENT_LIVE_TAB,
      't1',
      TextDocumentState.fromBody(Body.of('one')),
    );
    const before = TextDocumentState.merge(await storedUpdates(db.env, 't1'));
    expect(await compactLiveTab(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1')).toBe(1);
    const after = await storedUpdates(db.env, 't1');
    expect(after).toHaveLength(1);
    expect(TextDocumentState.paragraphs(TextDocumentState.load(after))).toEqual(
      TextDocumentState.paragraphs(TextDocumentState.load([before])),
    );
    expect(chunksOf(new Uint8Array(5), 2).map((c) => c.byteLength)).toEqual([2, 2, 1]);
  });
});

// live-editing-and-storage.md "Sending": an update too large for a frame goes by the door, an edit of the tab, stored
// by the room on its write queue.
describe('the update door', () => {
  // A room whose internal door runs the real room side over the test's database.
  function withRoom(db: SqliteD1) {
    const relayed: unknown[] = [];
    const room = new RoomLiveTabs(TEXT_DOCUMENT_LIVE_TAB, {
      env: db.env,
      enqueue: (step) => step(),
      sequence: (_from, op) => relayed.push(op),
      sendTo: () => {},
      position: () => ({ epoch: 'e', seq: 0 }),
    });
    // The room's own internal endpoint, over the live tab alone.
    const internal = {
      acceptPostedLiveTab: (
        frame: string,
        ...[documentId, tabId, update, sent]: Parameters<RoomLiveTabs['acceptPosted']>
      ) =>
        frame === 'text-document'
          ? room.acceptPosted(documentId, tabId, update, sent)
          : Promise.resolve('wrong-kind' as const),
    } as unknown as InternalRoom;
    const binding = {
      idFromName: (name: string) => name,
      get: () => ({
        fetch: async (input: string, init?: RequestInit) => {
          const url = new URL(input);
          const request = new Request(url, {
            method: init?.method ?? 'GET',
            body: init?.body ?? null,
          });
          return (
            (await answerInternal(internal, request, url)) ?? new Response(null, { status: 500 })
          );
        },
      }),
    };
    (db.env as unknown as { DOCUMENT_ROOM: unknown }).DOCUMENT_ROOM = binding;
    return relayed;
  }

  const post = (db: SqliteD1, tabId: string, bytes: Uint8Array, owner = 'owner') =>
    handleDocuments(
      makeTestRouteContext('POST', `/api/documents/D/text-documents/${tabId}/updates`, {
        env: db.env,
        owner,
        rawBody: bytes as unknown as string,
        headers: { 'Content-Type': 'application/octet-stream' },
      }),
    );

  it('stores an Editor’s update and relays it', async () => {
    const db = sqliteD1();
    await create(db);
    const relayed = withRoom(db);
    const res = await post(db, 't1', TextDocumentState.fromBody(Body.of('Pasted')));
    expect(res.status).toBe(204);
    const state = await call(db, 'GET', '/api/documents/D/text-documents/t1/state');
    expect(await bodyOfState(state)).toEqual(Body.of('Pasted'));
    expect(relayed).toHaveLength(1);
  });

  // kinds-outside-the-canvas.md "Whose id a change is under".
  it('refuses by name an update under a client id the room holds other changes under', async () => {
    const db = sqliteD1();
    await create(db);
    withRoom(db);
    const written = (text: string) => {
      const doc = TextDocumentState.load();
      doc.clientID = 1111;
      TextDocumentState.replaceBody(doc, Body.of(text));
      return TextDocumentState.encode(doc);
    };
    expect((await post(db, 't1', written('mine'))).status).toBe(204);
    expect((await post(db, 't1', written('mine'))).status).toBe(204);
    const otherwise = await post(db, 't1', written('other'));
    expect(otherwise.status).toBe(409);
    expect(await otherwise.json()).toEqual({ error: 'change_id_taken' });
  });

  // live-editing-and-storage.md "Revision and hash"; kinds-outside-the-canvas.md "The revision": the file, the
  // overview and the views answer the live revision, which moves with each stored update.
  it('answers the live revision a file was written from, as the overview and the views do', async () => {
    const db = sqliteD1();
    await create(db);
    withRoom(db);
    const revOfFile = async () => {
      const res = await call(db, 'GET', '/api/documents/D/text-documents/t1/file?type=fodt');
      return { etag: res.headers.get('ETag'), bytes: new Uint8Array(await res.arrayBuffer()) };
    };
    const overviewRev = async () => {
      const res = await call(db, 'GET', '/api/documents/D?view=overview&json=1');
      const body = await res.json<{ tabs: { tab: { id: string }; rev: number }[] }>();
      return body.tabs.find((t) => t.tab.id === 't1')!.rev;
    };
    const before = await revOfFile();
    // The same revision writes the same bytes.
    expect(await revOfFile()).toEqual(before);
    expect(before.etag).toBe(tabEtag(await overviewRev()));
    await post(db, 't1', TextDocumentState.fromBody(Body.of('Pasted')));
    const after = await revOfFile();
    expect(after.etag).toBe(tabEtag(await overviewRev()));
    expect(after.etag).not.toBe(before.etag);
    expect(after.bytes).not.toEqual(before.bytes);
    const view = await call(db, 'GET', '/api/documents/D/tabs/t1?view=text');
    expect(view.headers.get('ETag')).toBe(after.etag);
  });

  it('names an update that is none, and one past the cap', async () => {
    const db = sqliteD1();
    await create(db);
    withRoom(db);
    const invalid = await post(db, 't1', Uint8Array.of(9, 9, 9));
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({ error: 'update_invalid' });
    const huge = await post(db, 't1', new Uint8Array(TEXT_DOCUMENT_UPDATE_MAX_BYTES + 1));
    expect(huge.status).toBe(413);
    expect(await huge.json()).toEqual({ error: 'update_too_large' });
  });

  // live-editing-and-storage.md "Refused edits": the door names the limit an update would pass.
  it('refuses an update past the characters with the limit named', async () => {
    const db = sqliteD1();
    await create(db);
    withRoom(db);
    db.sql
      .prepare(
        `INSERT OR REPLACE INTO text_document_digest (tab_id, characters, words, pages, has_content, state_bytes, written_at)
         VALUES ('t1', ?, 0, 1, 1, 0, 1)`,
      )
      .run(TEXT_DOCUMENT_MAX_CHARS);
    const res = await post(db, 't1', TextDocumentState.fromBody(Body.of('more')));
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: 'document_too_large', limit: 'characters' });
  });

  it('answers 404 for a tab that is no text document, and 403 for a caller who may not edit', async () => {
    const db = sqliteD1();
    await create(db, {}, [textTab, { id: 'c', name: 'Canvas', elements: [] }]);
    withRoom(db);
    const update = TextDocumentState.fromBody(Body.of('x'));
    const canvas = await post(db, 'c', update);
    expect(canvas.status).toBe(404);
    expect(await canvas.json()).toEqual({ error: 'text_document_not_found' });
    expect((await post(db, 't1', update, 'stranger')).status).toBe(403);
  });
});

// live-editing-and-storage.md "Reconnecting": a catch-up reads only what it lacks, and the state's vector.
describe('the state since a reader’s vector', () => {
  it('answers only what the reader lacks, with the state’s vector', async () => {
    const db = sqliteD1();
    await create(db);
    const first = await call(db, 'GET', '/api/documents/D/text-documents/t1/state');
    const known = new Uint8Array(await first.arrayBuffer());
    await appendLiveTabUpdate(
      db.env,
      TEXT_DOCUMENT_LIVE_TAB,
      't1',
      TextDocumentState.fromBody(Body.of('Later')),
    );
    const vector = base64OfBytes(TextDocumentState.stateVectorOf(known));
    const res = await call(
      db,
      'GET',
      `/api/documents/D/text-documents/t1/state?since=${encodeURIComponent(vector)}`,
    );
    expect(res.status).toBe(200);
    const missing = new Uint8Array(await res.arrayBuffer());
    const reader = TextDocumentState.load([known, missing]);
    expect(TextDocumentState.paragraphs(reader)).toEqual(Body.of('Later'));
    const full = TextDocumentState.merge(await storedUpdates(db.env, 't1'));
    expect(res.headers.get('X-State-Vector')).toBe(
      base64OfBytes(TextDocumentState.stateVectorOf(full)),
    );
  });

  it('names a vector that is none', async () => {
    const db = sqliteD1();
    await create(db);
    const res = await call(db, 'GET', '/api/documents/D/text-documents/t1/state?since=***');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'state_vector_invalid' });
  });
});

// review.md "The dialog": Compare documents lists the person's text documents, from the document list.
describe('a text document in the document list', () => {
  it('says a document holding a text document is one', async () => {
    const db = sqliteD1();
    expect((await create(db)).status).toBe(201);
    const canvas = { id: 'c1', name: 'Board', elements: [] };
    expect(
      (await call(db, 'POST', '/api/documents', { id: 'C', name: 'Board', tabs: [canvas] })).status,
    ).toBe(201);
    const listed = await listDocumentsByOwner(db.env, 'owner');
    expect(listed.map((d) => [d.id, d.textDocument])).toEqual(
      expect.arrayContaining([
        ['D', true],
        ['C', undefined],
      ]),
    );
  });
});

// live-editing-and-storage.md "The digest" (card 66): a text document made from a file, or from a state (a template's,
// a copy's), has content from its first summary, so the Explorer asks for its preview at once.
describe('a text document made with writing', () => {
  const summaryOf = (db: SqliteD1) =>
    JSON.parse(
      (
        db.sql.prepare("SELECT content_summary FROM documents WHERE id = 'D'").get() as {
          content_summary: string;
        }
      ).content_summary,
    ) as { hasContent: boolean };

  // The room's own answer to the create: what D1's row is born with, before any drain.
  it('is answered with content by the room that made it', async () => {
    const db = sqliteD1();
    const room = documentRoom(db.env, 'E');
    const made = await room.create({
      identity: { kind: 'guest', ownerId: 'owner' } as never,
      owner: 'owner',
      recommit: false,
      savedAt: 1,
      createdAt: 1,
      presentation: null,
      itemTypes: null,
      tabs: [textTab as never],
      items: [],
      sheets: [],
      textDocuments: [
        { tabId: 't1', format: 'odf', state: TextDocumentState.fromBody(Body.of('Made')) },
      ],
    });
    expect(made.ok && made.summary.hasContent).toBe(true);
  });

  it('has content in its first summary, from a file', async () => {
    const db = sqliteD1();
    const file = base64OfBytes(fileOf(Body.of('From the file')));
    expect((await create(db, { textDocuments: [{ tabId: 't1', file }] })).status).toBe(201);
    expect(summaryOf(db).hasContent).toBe(true);
  });

  it('has content in its first summary, from a state', async () => {
    const db = sqliteD1();
    const state = base64OfBytes(TextDocumentState.fromBody(Body.of('From a template')));
    expect((await create(db, { textDocuments: [{ tabId: 't1', state }] })).status).toBe(201);
    expect(summaryOf(db).hasContent).toBe(true);
  });

  it('is empty when made blank', async () => {
    const db = sqliteD1();
    expect((await create(db)).status).toBe(201);
    expect(summaryOf(db).hasContent).toBe(false);
  });
});

// document-storage.md "Refreshing the summaries": an older text document, its summary pushed before it said so and
// unedited since, lists as one once the run has refreshed it.
describe('an older text document once the summaries are refreshed', () => {
  it('lists as a text document after the run, not before', async () => {
    const db = sqliteD1();
    expect((await create(db)).status).toBe(201);
    db.sql
      .prepare(
        "UPDATE documents SET content_summary = json_remove(content_summary, '$.textDocument') WHERE id = 'D'",
      )
      .run();
    const listed = async () =>
      (await listDocumentsByOwner(db.env, 'owner')).find((d) => d.id === 'D')?.textDocument;
    expect(await listed()).toBeUndefined();
    // The env itself: its DOCUMENT_ROOM is not enumerable, so a spread would lose it.
    const env = Object.assign(db.env as unknown as Env, { SUMMARY_REFRESH: SUMMARY_REFRESH_RUN });
    expect(await sweepSummaryRefresh(env, Date.now())).toMatchObject({ written: 1, failed: 0 });
    expect(await listed()).toBe(true);
  });
});
