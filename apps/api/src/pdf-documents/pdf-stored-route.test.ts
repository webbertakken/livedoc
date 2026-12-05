// docs/specs/035-pdf-documents/live-editing-and-storage.md "Replacing the stored file" (Without a socket); the
// command line's repository sync (files-print-and-sync.md "Repository sync"): POST .../stored reaches the room's own
// judge, and answers its refusal by name. GET .../state names the revision it was read at.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { revOfEtag } from '@livedoc/api-schema';
import type { BlobKey } from '@livedoc/document';
import { PdfLiveChanges } from '@livedoc/pdf-documents';
import { testFilesBucket } from '../blob-store/test-files-bucket';
import { getTab } from '../db';
import { createShareLink } from '../db/share';
import { storedUpdates } from '../live-tabs/live-tab-store';
import { answerInternal, type InternalRoom } from '../room-internal';
import { handleDocuments } from '../routes/documents';
import { makeTestRouteContext } from '../routes/test-route-context';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { PDF_LIVE_TAB } from './pdf-live-tab';
import { makePdfDocument, pdfRoom, storeBlob } from './pdf-room-test-kit';

const bytesOf = (text: string) => Uint8Array.from(new TextEncoder().encode(text));
const FIRST = bytesOf('%PDF-1.7\nthe file as it came\n%%EOF\n');
const SECOND = bytesOf('%PDF-1.7\nthe file changed in a repository\n%%EOF\n');

let db: SqliteD1;
let first: BlobKey;
let second: BlobKey;
let reached: number;

const at = async () =>
  PdfLiveChanges.fingerprint(PdfLiveChanges.load(await storedUpdates(db.env, PDF_LIVE_TAB, 't1')));

async function asking(over: Record<string, unknown> = {}) {
  return {
    from: first,
    blob: second,
    size: SECOND.byteLength,
    pages: 1,
    reason: 'sync',
    at: await at(),
    ...over,
  };
}

/** The document's room, answering its internal doors as the Durable Object does. */
function roomAnswering(over: Partial<InternalRoom> = {}) {
  const { tabs } = pdfRoom(db.env);
  const room = {
    replaceLiveTab: (documentId: string, level: 'edit' | 'participate' | 'view', op: unknown) =>
      (op as { kind?: unknown }).kind === 'pdf-stored'
        ? tabs.replaceAsked({ documentId, level }, op)
        : Promise.resolve(null),
    ...over,
  } as InternalRoom;
  (db.env as unknown as { DOCUMENT_ROOM: unknown }).DOCUMENT_ROOM = {
    idFromName: (name: string) => name,
    get: () => ({
      fetch: async (input: string, init?: RequestInit) => {
        reached += 1;
        const url = new URL(input);
        const request = new Request(url, init);
        return (await answerInternal(room, request, url)) ?? new Response(null, { status: 404 });
      },
    }),
  };
}

const ask = (body: unknown, { tab = 't1', code }: { tab?: string; code?: string } = {}) =>
  handleDocuments(
    makeTestRouteContext('POST', `/api/documents/D/pdf-documents/${tab}/stored`, {
      env: db.env,
      owner: code ? 'bo' : 'ada',
      body,
      ...(code ? { headers: { 'X-Share-Code': code } } : {}),
    }),
  );

beforeEach(async () => {
  db = sqliteD1();
  db.env.FILES = testFilesBucket();
  reached = 0;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
  first = await storeBlob(db.env, FIRST);
  second = await storeBlob(db.env, SECOND);
  expect(await makePdfDocument(db.env, first, FIRST.byteLength)).toBe(201);
  roomAnswering();
});
afterEach(() => vi.restoreAllMocks());

describe('POST /documents/{id}/pdf-documents/{tabId}/stored', () => {
  it('makes the file the stored file through the room’s judge, answering what it stored', async () => {
    const res = await ask(await asking());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      stored: { blob: second, size: SECOND.byteLength, pages: 1, reason: 'sync' },
    });
    expect((await getTab(db.env, 'D', 't1'))?.blob).toBe(second);
    expect(console.info).toHaveBeenCalledWith('[pdf] stored-asked document=D tab=t1 reason=sync');
  });

  it('answers the judge’s refusal by name, with its status', async () => {
    const cases: [Record<string, unknown>, number, string][] = [
      [{ from: second, blob: first, size: FIRST.byteLength }, 409, 'stored_file_changed'],
      [{ at: 'e'.repeat(64) }, 409, 'live_changes_moved'],
      [{ size: SECOND.byteLength + 1 }, 409, 'blob_missing'],
    ];
    for (const [over, status, error] of cases) {
      const res = await ask(await asking(over));
      expect([res.status, await res.json()]).toEqual([status, { error }]);
    }
    expect(console.warn).toHaveBeenCalledWith(
      '[pdf] stored-refused document=D tab=t1 name=blob_missing',
    );
    delete db.env.FILES;
    const unstored = await ask(await asking());
    expect([unstored.status, await unstored.json()]).toEqual([503, { error: 'files_unavailable' }]);
  });

  // files-print-and-sync.md "Repository sync": a Participant's sync is refused by its level, before any check of
  // the file; their signed file is checked further, as a socket's is (422).
  it('refuses a Participant’s sync by its level, judging their signed file as the socket does', async () => {
    await createShareLink(db.env, 'D', 'PARTCODE', 'participate');
    const sync = await ask(await asking(), { code: 'PARTCODE' });
    expect([sync.status, await sync.json()]).toEqual([403, { error: 'level_too_low' }]);
    const signed = await ask(await asking({ reason: 'signed' }), { code: 'PARTCODE' });
    expect([signed.status, await signed.json()]).toEqual([422, { error: 'not_an_addition' }]);
    expect((await getTab(db.env, 'D', 't1'))?.blob).toBe(first);
  });

  it('refuses a Viewer at the door, never reaching the room', async () => {
    await createShareLink(db.env, 'D', 'VIEWCODE', 'view');
    const res = await ask(await asking(), { code: 'VIEWCODE' });
    expect([res.status, await res.json()]).toEqual([403, { error: 'level_too_low' }]);
    expect(reached).toBe(0);
  });

  it('refuses a body that is no asking, and a tab that is no PDF', async () => {
    for (const body of [null, { ...(await asking()), pages: 0 }, { reason: 'sync' }]) {
      const res = await ask(body);
      expect([res.status, await res.json()]).toEqual([400, { error: 'replacement_invalid' }]);
    }
    const text = await ask(await asking(), { tab: 't2' });
    expect([text.status, await text.json()]).toEqual([404, { error: 'pdf_not_found' }]);
    expect(reached).toBe(1);
  });

  it('answers room_unavailable when the room is not reached', async () => {
    (db.env as unknown as { DOCUMENT_ROOM: unknown }).DOCUMENT_ROOM = {
      idFromName: (name: string) => name,
      get: () => ({ fetch: async () => Promise.reject(new Error('gone')) }),
    };
    const res = await ask(await asking());
    expect([res.status, await res.json()]).toEqual([503, { error: 'room_unavailable' }]);
  });

  it('refuses a body that is not JSON, and a link to another tab as no PDF', async () => {
    const garbled = await handleDocuments(
      makeTestRouteContext('POST', '/api/documents/D/pdf-documents/t1/stored', {
        env: db.env,
        owner: 'ada',
        rawBody: 'not json',
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    expect([garbled.status, await garbled.json()]).toEqual([400, { error: 'replacement_invalid' }]);
    await createShareLink(db.env, 'D', 'TABCODE', 'participate', 'never', 't2');
    const other = await ask(await asking(), { code: 'TABCODE' });
    expect([other.status, await other.json()]).toEqual([404, { error: 'pdf_not_found' }]);
    expect(reached).toBe(0);
  });

  it('refuses a caller with no identity', async () => {
    const nobody = await handleDocuments(
      makeTestRouteContext('POST', '/api/documents/D/pdf-documents/t1/stored', {
        env: db.env,
        owner: null,
        body: await asking(),
      }),
    );
    expect(nobody.status).toBe(400);
  });

  it('refuses a stranger, and a document that is not there', async () => {
    const stranger = await handleDocuments(
      makeTestRouteContext('POST', '/api/documents/D/pdf-documents/t1/stored', {
        env: db.env,
        owner: 'eve',
        body: await asking(),
      }),
    );
    expect(stranger.status).toBe(403);
    const missing = await handleDocuments(
      makeTestRouteContext('POST', '/api/documents/X/pdf-documents/t1/stored', {
        env: db.env,
        owner: 'ada',
        body: await asking(),
      }),
    );
    expect(missing.status).toBe(404);
  });
});

describe('GET /documents/{id}/pdf-documents/{tabId}/state', () => {
  it('names the tab’s revision as its ETag, moving with a replacement', async () => {
    const read = () =>
      handleDocuments(
        makeTestRouteContext('GET', '/api/documents/D/pdf-documents/t1/state', {
          env: db.env,
          owner: 'ada',
        }),
      );
    const before = revOfEtag((await read()).headers.get('ETag'));
    expect(before).not.toBeNull();
    expect((await ask(await asking())).status).toBe(200);
    expect(revOfEtag((await read()).headers.get('ETag'))).toBeGreaterThan(before!);
  });
});

describe('the room’s replacement door', () => {
  const door = (room: Partial<InternalRoom>, query: string, op: unknown) => {
    const url = new URL(`https://room/live-tab-replace?${query}`);
    const request = new Request(url, { method: 'POST', body: JSON.stringify({ op }) });
    return answerInternal(room as InternalRoom, request, url);
  };

  it('answers what never reached a judge by what stopped it', async () => {
    const answer = (replaced: unknown) => ({ replaceLiveTab: async () => replaced as never });
    expect((await door(answer(null), 'level=edit', {}))!.status).toBe(400);
    expect((await door(answer(null), 'document=D&level=edit', {}))!.status).toBe(400);
    const unjudged = async (refusal: string) =>
      (await door(answer({ ok: false, judged: false, tabId: null, refusal }), 'document=D', {}))!
        .status;
    expect([
      await unjudged('shape'),
      await unjudged('wrong-kind'),
      await unjudged('no-store'),
    ]).toEqual([400, 404, 503]);
    expect(await unjudged('unknown')).toBe(400);
  });

  it('reads the caller’s level as the route says it, the lowest when it says none it knows', async () => {
    const levels: string[] = [];
    const room = {
      replaceLiveTab: async (_d: string, level: string) => {
        levels.push(level);
        return { ok: true as const, tabId: 't1' };
      },
    };
    expect((await door(room, 'document=D&level=participate', {}))!.status).toBe(200);
    expect((await door(room, 'document=D&level=owner', {}))!.status).toBe(200);
    expect(levels).toEqual(['participate', 'view']);
  });
});
