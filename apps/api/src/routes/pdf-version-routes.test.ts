// docs/specs/035-pdf-documents/version-history.md "The api", "Share roles": a PDF document's versions through the
// api, an Editor's to name and restore, a Participant's to see, a Viewer's not at all.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import {
  Mark,
  PageName,
  PdfLiveChanges,
  PdfThreads,
  PdfVersions,
  type Quad,
} from '@livedoc/pdf-documents';
import { bytesOfBase64 } from '@livedoc/text-documents';
import { testFilesBucket } from '../blob-store/test-files-bucket';
import { createShareLink } from '../db/share';
import { storedUpdates } from '../live-tabs/live-tab-store';
import { RoomLiveTabs } from '../live-tabs/room-live-tabs';
import { RoomLiveTabVersions } from '../live-versions/room-live-tab-versions';
import { applyLiveTabVersionWrite } from '../live-versions/version-write';
import { PDF_LIVE_TAB } from '../pdf-documents/pdf-live-tab';
import { makePdfDocument, storeBlob } from '../pdf-documents/pdf-room-test-kit';
import { restoreEarlierPdfVersion } from '../pdf-documents/pdf-version-restore';
import { PDF_VERSIONED } from '../pdf-documents/pdf-versions';
import { answerInternal, type InternalRoom } from '../room-internal';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { handleDocuments } from './documents';
import { makeTestRouteContext } from './test-route-context';

const bytesOf = (text: string) => Uint8Array.from(new TextEncoder().encode(text));
const FIRST = bytesOf('%PDF-1.7\nthe file as it came\n%%EOF\n');
const SECOND = bytesOf('%PDF-1.7\nthe file as it came\n%%EOF\nwith one addition\n%%EOF\n');
const QUAD: Quad = [72, 730, 300, 730, 72, 716, 300, 716];
const BASE = '/api/documents/D/pdf-documents/t1/versions';

let db: SqliteD1;
let first: BlobKey;
let second: BlobKey;
let tabs: RoomLiveTabs;
let versions: RoomLiveTabVersions;

function call(method: string, path: string, body?: unknown, code?: string, owner = 'ada') {
  return handleDocuments(
    makeTestRouteContext(method, path, {
      env: db.env,
      owner,
      ...(body === undefined ? {} : { body }),
      ...(code ? { headers: { 'X-Share-Code': code } } : {}),
    }),
  );
}

/** One highlight on the stored file, posted through the room's door by Ada. */
async function highlight(id: string, on: BlobKey) {
  const doc = PdfLiveChanges.load(await storedUpdates(db.env, PDF_LIVE_TAB, 't1'));
  const before = PdfLiveChanges.stateVectorOf(PdfLiveChanges.encode(doc));
  PdfLiveChanges.setStored(doc, { blob: on, pages: 2 });
  PdfLiveChanges.addMark(
    doc,
    Mark.highlight({
      ...{ id, page: PageName.ofObject(4), quads: [QUAD], text: 'words' },
      ...{ colour: '#fff3a3', opacity: 1, author: 'Ada', createdAt: 1_795_000_000_000 },
    })!,
  );
  const update = PdfLiveChanges.since(PdfLiveChanges.encode(doc), before);
  expect(await tabs.acceptPosted('D', 't1', update, { on, adderKey: 'k-ada' })).toBe('stored');
}

beforeEach(async () => {
  db = sqliteD1();
  db.env.FILES = testFilesBucket();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
  first = await storeBlob(db.env, FIRST);
  second = await storeBlob(db.env, SECOND);
  expect(await makePdfDocument(db.env, first, FIRST.byteLength)).toBe(201);
  versions = new RoomLiveTabVersions({
    env: db.env,
    versioned: PDF_VERSIONED,
    storedUpdates: (tabId) => storedUpdates(db.env, PDF_LIVE_TAB, tabId),
    storeUpdate: (place, update) => tabs.storeAndRelay(place.documentId, place.tabId, update),
    restoreEarlier: (place, version, by) =>
      restoreEarlierPdfVersion(db.env, tabs, place, version, by),
  });
  tabs = new RoomLiveTabs(PDF_LIVE_TAB, {
    env: db.env,
    enqueue: (step) => step(),
    sequence: () => 0,
    sendTo: () => {},
    position: () => ({ epoch: 'e', seq: 0 }),
    stored: (place, update, by) => versions.stored(place, update, by),
    replaced: (place, replaced) => versions.replaced(place, replaced),
  });
  // The room the routes reach: its internal endpoint over the keeper on the same store.
  const room = {
    writeLiveTabVersion: (write) => applyLiveTabVersionWrite(versions, write),
  } as Pick<InternalRoom, 'writeLiveTabVersion'> as InternalRoom;
  (db.env as unknown as { DOCUMENT_ROOM: unknown }).DOCUMENT_ROOM = {
    idFromName: (name: string) => name,
    get: () => ({
      fetch: async (input: string, init?: RequestInit) =>
        (await answerInternal(room, new Request(input, init), new URL(input))) ??
        new Response(null, { status: 404 }),
    }),
  };
});
afterEach(() => vi.restoreAllMocks());

type Listed = { versions: { id: string; term: number; blob: string; reason: string | null }[] };

describe('PDF document version routes', () => {
  it('lists the versions with their term and file, and the term now', async () => {
    expect(await (await call('GET', BASE)).json()).toEqual({
      versions: [],
      lastEdit: null,
      term: 1,
    });
    await highlight('m1', first);
    const named = await call('POST', BASE, { name: 'Draft', author: { name: 'Ada' } });
    expect(await named.json()).toMatchObject({
      version: { name: 'Draft', term: 1, blob: first, reason: null, pinned: false },
    });
    const list = await (await call('GET', BASE)).json<Listed & { lastEdit: unknown }>();
    expect(list.versions).toHaveLength(1);
    expect(list.lastEdit).toMatchObject({ editor: { key: 'k-ada' } });
  });

  it('reads a version of an earlier term with that term’s kept live changes, and restores it', async () => {
    await highlight('m1', first);
    const { version } = await (
      await call('POST', BASE, { name: 'First' })
    ).json<{
      version: { id: string };
    }>();
    const held = PdfLiveChanges.load(await storedUpdates(db.env, PDF_LIVE_TAB, 't1'));
    const replaced = await tabs.replaceAsked(
      { documentId: 'D', level: 'edit' },
      {
        ...{ kind: 'pdf-stored', tabId: 't1', from: first, blob: second, size: SECOND.byteLength },
        ...{ pages: 2, reason: 'reduced', at: await PdfLiveChanges.fingerprint(held) },
      },
    );
    expect(replaced.ok).toBe(true);
    const read = await (
      await call('GET', `${BASE}/${version.id}`)
    ).json<{
      changes: string | null;
      version: { term: number };
    }>();
    expect(read.version.term).toBe(1);
    expect(read.changes).toEqual(expect.any(String));
    const list = await (await call('GET', BASE)).json<Listed & { term: number }>();
    expect(list.term).toBe(2);
    const current = list.versions[0]!;
    expect(current).toMatchObject({ term: 2, blob: second, reason: 'reduced' });
    expect(
      (await (await call('GET', `${BASE}/${current.id}`)).json<{ changes: null }>()).changes,
    ).toBeNull();
    const restored = await call('POST', `${BASE}/${version.id}`, {});
    expect(await restored.json()).toMatchObject({
      version: { restoredFrom: version.id, reason: 'restored', blob: first },
    });
  });

  // "What it shows", "Share roles": never a comment thread, so an earlier term's come to an Editor alone.
  it('reads a Participant an earlier term’s version without its comment threads', async () => {
    await highlight('m1', first);
    const doc = PdfLiveChanges.load(await storedUpdates(db.env, PDF_LIVE_TAB, 't1'));
    const before = PdfLiveChanges.stateVectorOf(PdfLiveChanges.encode(doc));
    const author = { key: 'k-ada', name: 'Ada', colour: '#0284c7' };
    PdfThreads.begin(doc, 'm1', { id: 'c1', text: 'REMARK of then', at: 1, author }, 'test');
    const update = PdfLiveChanges.since(PdfLiveChanges.encode(doc), before);
    expect(await tabs.acceptPosted('D', 't1', update, { on: first })).toBe('stored');
    const { version } = await (
      await call('POST', BASE, { name: 'Draft' })
    ).json<{ version: { id: string } }>();
    const held = PdfLiveChanges.load(await storedUpdates(db.env, PDF_LIVE_TAB, 't1'));
    const replaced = await tabs.replaceAsked(
      { documentId: 'D', level: 'edit' },
      {
        ...{ kind: 'pdf-stored', tabId: 't1', from: first, blob: second, size: SECOND.byteLength },
        ...{ pages: 2, reason: 'reduced', at: await PdfLiveChanges.fingerprint(held) },
      },
    );
    expect(replaced.ok).toBe(true);
    await createShareLink(db.env, 'D', 'PARTCODE', 'participate');
    const read = async (code?: string) => {
      const owner = code ? 'visitor' : 'ada';
      const response = await call('GET', `${BASE}/${version.id}`, undefined, code, owner);
      return response.json<{ changes: string; snapshot: string }>();
    };
    const { changes, snapshot } = await read('PARTCODE');
    const holds = (state: string) => atob(state).includes('REMARK of then');
    const drawn = PdfVersions.versionDocument([bytesOfBase64(changes)!], bytesOfBase64(snapshot)!);
    expect(holds(changes)).toBe(false);
    expect([...PdfLiveChanges.marks(drawn)].length).toBe(1);
    expect(holds((await read()).changes)).toBe(true);
  });

  it('answers a signed version’s name removed as refused, and a tab that is no PDF as not found', async () => {
    const held = PdfLiveChanges.load(await storedUpdates(db.env, PDF_LIVE_TAB, 't1'));
    await tabs.replaceAsked(
      { documentId: 'D', level: 'edit' },
      {
        ...{ kind: 'pdf-stored', tabId: 't1', from: first, blob: second, size: SECOND.byteLength },
        ...{ pages: 2, reason: 'signed', at: await PdfLiveChanges.fingerprint(held) },
      },
    );
    const [signed] = (await (await call('GET', BASE)).json<Listed>()).versions;
    const unnamed = await call('PUT', `${BASE}/${signed!.id}`, { name: '' });
    expect(unnamed.status).toBe(409);
    expect(await unnamed.json()).toEqual({ error: 'version_signed' });
    expect(await (await call('GET', '/api/documents/D/pdf-documents/t2/versions')).json()).toEqual({
      error: 'pdf_not_found',
    });
  });

  describe('share roles', () => {
    beforeEach(async () => {
      await createShareLink(db.env, 'D', 'EDITCODE', 'edit');
      await createShareLink(db.env, 'D', 'PARTCODE', 'participate');
      await createShareLink(db.env, 'D', 'VIEWCODE', 'view');
      await createShareLink(db.env, 'D', 'SCOPED02', 'participate', 'never', 't2');
    });

    it.each([
      ['EDITCODE', 200, 200],
      ['PARTCODE', 200, 403],
      ['VIEWCODE', 403, 403],
      ['SCOPED02', 404, 404],
    ])('answers a visitor on %s: reading %i, naming %i', async (code, reads, names) => {
      await highlight('m1', first);
      expect((await call('GET', BASE, undefined, code, 'guest')).status).toBe(reads);
      expect((await call('POST', BASE, { name: 'X' }, code, 'guest')).status).toBe(names);
    });
  });
});
