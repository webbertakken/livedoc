// docs/specs/035-pdf-documents/version-history.md: a PDF document's versions in its room. Taking, across a replacement
// (a version opened, the old term's live changes kept, a signed file kept for good, a history cut), restoring in the
// current term and in an earlier one, and what a named version holds.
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
import { base64OfBytes, bytesOfBase64 } from '@livedoc/text-documents';
import { sweepBlobs } from '../blob-store/blob-retention';
import { testFilesBucket } from '../blob-store/test-files-bucket';
import { tabBlobHolds } from '../blob-store/tab-blobs';
import { getTab, heldBlob } from '../db';
import { storedUpdates } from '../live-tabs/live-tab-store';
import { RoomLiveTabs } from '../live-tabs/room-live-tabs';
import { RoomLiveTabVersions } from '../live-versions/room-live-tab-versions';
import { versionHolds, versionsTold } from '../live-versions/version-holds';
import { versionReadParts, versionRows } from '../live-versions/version-rows';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { PDF_LIVE_TAB } from './pdf-live-tab';
import { documentBlobHold } from './pdf-document-store';
import { previousStoredFiles } from './pdf-previous';
import { makePdfDocument, storeBlob } from './pdf-room-test-kit';
import { currentPdfTerm, keptPdfChanges, PDF_VERSION_TABLES } from './pdf-terms';
import { parsePdfStored } from './pdf-replacement';
import { PDF_VERSION_HOLDS } from './pdf-version-holds';
import { restoreEarlierPdfVersion } from './pdf-version-restore';
import { PDF_VERSIONED } from './pdf-versions';

const bytesOf = (text: string) => Uint8Array.from(new TextEncoder().encode(text));
const FIRST = bytesOf('%PDF-1.7\nthe file as it came\n%%EOF\n');
const SECOND = bytesOf('%PDF-1.7\nthe file as it came\n%%EOF\nwith one addition\n%%EOF\n');
const QUAD: Quad = [72, 730, 300, 730, 72, 716, 300, 716];
const PLACE = { documentId: 'D', tabId: 't1' };
const ADA = { key: 'k-ada', name: 'Ada', color: '#1a73e8' };
const BEN = { key: 'k-ben', name: 'Ben', color: '#188038' };
const author = { key: 'k-ada', name: 'Ada', colour: '#1a73e8' };

/** A PDF tab's live changes, as a browser holds them. */
type LiveChanges = ReturnType<typeof PdfLiveChanges.load>;

let db: SqliteD1;
let first: BlobKey;
let second: BlobKey;

beforeEach(async () => {
  db = sqliteD1();
  db.env.FILES = testFilesBucket();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
  first = await storeBlob(db.env, FIRST);
  second = await storeBlob(db.env, SECOND);
  expect(await makePdfDocument(db.env, first, FIRST.byteLength)).toBe(201);
});
afterEach(() => vi.restoreAllMocks());

/** The room as the document's: its PDF tabs, their keeper of versions told of every stored update and replacement. */
function room() {
  let now = Date.UTC(2026, 11, 21, 9);
  let ids = 0;
  const everyone: unknown[] = [];
  let tabs: RoomLiveTabs | null = null;
  const versions = new RoomLiveTabVersions({
    env: db.env,
    versioned: PDF_VERSIONED,
    storedUpdates: (tabId) => storedUpdates(db.env, PDF_LIVE_TAB, tabId),
    storeUpdate: (place, update) => tabs!.storeAndRelay(place.documentId, place.tabId, update),
    restoreEarlier: (place, version, by) =>
      restoreEarlierPdfVersion(db.env, tabs!, place, version, by),
    now: () => now,
    newId: () => `v${(ids += 1)}`,
  });
  tabs = new RoomLiveTabs(PDF_LIVE_TAB, {
    env: db.env,
    enqueue: (step) => step(),
    sequence: (_from, op) => everyone.push(op),
    sendTo: () => {},
    position: () => ({ epoch: 'e', seq: 0 }),
    stored: (place, update, by) => versions.stored(place, update, by),
    replaced: (place, replaced) => versions.replaced(place, replaced),
  });
  // A person's browser: one live document on the stored file, each change posted through the room's door.
  let browser = PdfLiveChanges.load();
  const change = async (on: BlobKey, write: (doc: LiveChanges) => void, by = ADA) => {
    const before = PdfLiveChanges.stateVectorOf(PdfLiveChanges.encode(browser));
    write(browser);
    const update = PdfLiveChanges.since(PdfLiveChanges.encode(browser), before);
    expect(await tabs.acceptPosted('D', 't1', update, { on, adderKey: by.key })).toBe('stored');
  };
  const highlight = (id: string, on: BlobKey) =>
    change(on, (doc) => {
      PdfLiveChanges.setStored(doc, { blob: on, pages: 2 });
      PdfLiveChanges.addMark(
        doc,
        Mark.highlight({
          ...{ id, page: PageName.ofObject(4), quads: [QUAD], text: 'words' },
          ...{ colour: '#fff3a3', opacity: 1, author: 'Ada', createdAt: 1_795_000_000_000 },
        })!,
      );
    });
  const held = async () => PdfLiveChanges.load(await storedUpdates(db.env, PDF_LIVE_TAB, 't1'));
  /** Replaces the stored file with the second, as a client that baked everything asks. */
  const replace = async (reason: string, by: { level?: 'edit' | 'participate' } = {}) =>
    tabs.replaceAsked(
      { documentId: 'D', level: by.level ?? 'edit', adderKey: BEN.key, author: BEN },
      {
        ...{ kind: 'pdf-stored', tabId: 't1', from: first, blob: second, size: SECOND.byteLength },
        ...{ pages: 2, reason, at: await PdfLiveChanges.fingerprint(await held()) },
      },
    );
  const rows = () => versionRows(db.env, PDF_VERSION_TABLES, 't1');
  const markIds = (doc: LiveChanges) => PdfLiveChanges.marks(doc).map((mark) => mark.id);
  return {
    ...{ versions, tabs, everyone, change, highlight, held, replace, rows, markIds },
    tick: (ms: number) => (now += ms),
    // The browser hears a replacement: it reads the live changes again.
    renew: async () => {
      browser = await held();
    },
  };
}

describe('a PDF document’s versions', () => {
  it('are taken after a window of changes, on the stored file of the term', async () => {
    const r = room();
    await r.highlight('m1', first);
    r.tick(PDF_VERSIONED.caps.everyMs);
    await r.highlight('m2', first);
    const [version] = await r.rows();
    expect(version).toMatchObject({ term: 1, blob: first, reason: null, kind: 'automatic' });
    expect(version!.editors).toEqual([{ ...ADA, name: null, color: null }]);
  });

  it('name the current version, and read it back as it stood', async () => {
    const r = room();
    await r.highlight('m1', first);
    const named = await r.versions.nameCurrent(PLACE, 'Draft', ADA);
    expect(named).toMatchObject({ ok: true, version: { name: 'Draft', term: 1 } });
    await r.highlight('m2', first);
    const read = versionReadParts(await r.rows(), 'v1', new Map())!;
    const doc = PdfVersions.versionDocument(
      await storedUpdates(db.env, PDF_LIVE_TAB, 't1'),
      bytesOfBase64(read.snapshot)!,
    );
    expect(r.markIds(doc)).toEqual(['m1']);
  });

  it('restore one in the current term as one change, the threads untouched', async () => {
    const r = room();
    await r.highlight('m1', first);
    await r.versions.nameCurrent(PLACE, 'One mark', ADA);
    await r.highlight('m2', first);
    await r.change(first, (doc) =>
      PdfThreads.begin(doc, 'm2', { id: 'c1', text: 'Why?', at: 1, author }, null),
    );
    expect(await r.versions.restore(PLACE, 'v1', BEN)).toMatchObject({
      ok: true,
      version: { restoredFrom: 'v1' },
    });
    const held = await r.held();
    expect(r.markIds(held)).toEqual(['m1']);
    expect(PdfThreads.read(held).map((thread) => thread.mark)).toEqual(['m2']);
  });
});

describe('across a replacement', () => {
  it('opens a version on the new file, keeping the old term’s changes, so its versions still read', async () => {
    const r = room();
    await r.highlight('m1', first);
    await r.versions.nameCurrent(PLACE, 'Before', ADA);
    await r.highlight('m2', first);
    expect(await r.replace('flattened')).toMatchObject({ ok: true });
    expect(await currentPdfTerm(db.env, 't1')).toBe(2);
    const [before, opened] = await r.rows();
    expect(before).toMatchObject({ term: 1, blob: first, name: 'Before' });
    expect(opened).toMatchObject({ term: 2, blob: second, reason: 'flattened', takenBy: BEN });
    expect(opened!.editors.map((editor) => editor.key)).toEqual([ADA.key, BEN.key]);
    const kept = await keptPdfChanges(db.env, 't1', 1);
    const read = versionReadParts(await r.rows(), before!.id, new Map())!;
    const doc = PdfVersions.versionDocument([kept!], bytesOfBase64(read.snapshot)!);
    expect(r.markIds(doc)).toEqual(['m1']);
    // The previous version ended term 1, and a named version in it keeps it for good.
    expect(await previousStoredFiles(db.env, 't1')).toEqual([
      expect.objectContaining({ blob: first, kept: true }),
    ]);
    expect(
      tabBlobHolds({ kind: 'pdf', blob: second, size: 9 }, await previousStoredFiles(db.env, 't1')),
    ).toContainEqual({ key: first, until: null });
  });

  it('holds a previous version only until its day where no named version is in its term', async () => {
    const r = room();
    await r.highlight('m1', first);
    expect(await r.replace('budget')).toMatchObject({ ok: true });
    expect(await previousStoredFiles(db.env, 't1')).toEqual([
      expect.objectContaining({ blob: first, kept: false }),
    ]);
  });

  // signing.md "Changes after a signature": the signed file is kept for good, its name the reader's to say.
  it('names a signed file’s version for good: renamed, never unnamed, counted with no cap', async () => {
    const r = room();
    expect(await r.replace('signed', { level: 'participate' })).toMatchObject({ ok: false });
    expect(await r.replace('signed')).toMatchObject({ ok: true });
    const [signed] = await r.rows();
    expect(signed).toMatchObject({ kind: 'named', name: null, pinned: true, reason: 'signed' });
    expect(await r.versions.name(PLACE, signed!.id, null, ADA)).toEqual({
      ok: false,
      error: 'version_signed',
    });
    expect(await r.versions.name(PLACE, signed!.id, 'Signed copy', ADA)).toMatchObject({
      ok: true,
    });
  });

  // redaction-and-protection.md "What applying removes": nothing earlier is left to read.
  it('cuts the history on a redaction: no version, no kept change, no previous version', async () => {
    const r = room();
    await r.highlight('m1', first);
    await r.versions.nameCurrent(PLACE, 'Before', ADA);
    expect(await r.replace('redacted')).toMatchObject({ ok: true });
    const rows = await r.rows();
    expect(rows.map((row) => row.reason)).toEqual(['redacted']);
    expect(await keptPdfChanges(db.env, 't1', 1)).toBeNull();
    expect(await previousStoredFiles(db.env, 't1')).toEqual([]);
  });
});

describe('restoring a version of an earlier term', () => {
  it('makes its file the stored file and its changes the live changes, the threads of now kept', async () => {
    const r = room();
    await r.highlight('m1', first);
    await r.versions.nameCurrent(PLACE, 'On the first', ADA);
    expect(await r.replace('flattened')).toMatchObject({ ok: true });
    await r.renew();
    await r.change(second, (doc) =>
      PdfThreads.begin(doc, 'm9', { id: 'c1', text: 'Later', at: 2, author }, null),
    );
    const restored = await r.versions.restore(PLACE, 'v1', ADA);
    expect(restored).toMatchObject({ ok: true, version: { restoredFrom: 'v1', term: 3 } });
    expect(await getTab(db.env, 'D', 't1')).toMatchObject({ blob: first, size: FIRST.byteLength });
    const held = await r.held();
    expect(r.markIds(held)).toEqual(['m1']);
    expect(PdfThreads.read(held).map((thread) => thread.mark)).toEqual(['m9']);
    // Everyone hears it as any replacement; the file restored over is a previous version, its term's changes kept.
    expect(r.everyone).toContainEqual(
      expect.objectContaining({
        kind: 'pdf-stored',
        from: second,
        blob: first,
        reason: 'restored',
      }),
    );
    expect((await previousStoredFiles(db.env, 't1')).map((p) => p.blob)).toEqual([second, first]);
    expect(await keptPdfChanges(db.env, 't1', 2)).not.toBeNull();
  });

  it('is refused where the file’s bytes are no longer held', async () => {
    const r = room();
    await r.highlight('m1', first);
    await r.versions.nameCurrent(PLACE, 'On the first', ADA);
    expect(await r.replace('flattened')).toMatchObject({ ok: true });
    db.sql.prepare('DELETE FROM blobs WHERE key = ?').run(first);
    expect(await r.versions.restore(PLACE, 'v1', ADA)).toEqual({
      ok: false,
      error: 'blob_missing',
    });
  });

  it('is asked by the room alone: never as a bare replacement, nor of the current term', async () => {
    const r = room();
    await r.highlight('m1', first);
    await r.versions.nameCurrent(PLACE, 'Now', ADA);
    const at = await PdfLiveChanges.fingerprint(await r.held());
    const asked = (version: string) =>
      r.tabs.replaceAsked(
        { documentId: 'D', level: 'edit' },
        { kind: 'pdf-stored', tabId: 't1', from: first, reason: 'restored', version, at },
      );
    expect(await asked('v1')).toMatchObject({ ok: false, refusal: 'version_not_found' });
    expect(await asked('nope')).toMatchObject({ ok: false, refusal: 'version_not_found' });
    expect(base64OfBytes(Uint8Array.of(1))).toBe('AQ==');
  });
});

describe('a restore the judge refuses', () => {
  /** A version named in term 1, then the stored file replaced: the room ready to restore it. */
  async function earlier() {
    const r = room();
    await r.highlight('m1', first);
    await r.versions.nameCurrent(PLACE, 'On the first', ADA);
    expect(await r.replace('flattened')).toMatchObject({ ok: true });
    const at = await PdfLiveChanges.fingerprint(await r.held());
    const ask = (over: Record<string, unknown> = {}, level: 'edit' | 'participate' = 'edit') =>
      r.tabs.replaceAsked(
        { documentId: 'D', level },
        {
          ...{
            kind: 'pdf-stored',
            tabId: 't1',
            from: second,
            reason: 'restored',
            version: 'v1',
            at,
          },
          ...over,
        },
      );
    return { r, ask };
  }

  it('by the asker’s level, the file moved, or the live changes moved', async () => {
    const { ask } = await earlier();
    expect(await ask({}, 'participate')).toMatchObject({ refusal: 'level_too_low' });
    expect(await ask({ from: first })).toMatchObject({ refusal: 'stored_file_changed' });
    expect(await ask({ at: first })).toMatchObject({ refusal: 'live_changes_moved' });
  });

  it('by a version whose term kept no changes or whose file is unnamed', async () => {
    const { ask } = await earlier();
    db.sql.prepare("UPDATE pdf_versions SET blob = NULL WHERE id = 'v1'").run();
    expect(await ask()).toMatchObject({ refusal: 'version_not_found' });
    db.sql.prepare("UPDATE pdf_versions SET blob = ? WHERE id = 'v1'").run(first);
    db.sql.prepare('DELETE FROM pdf_previous_changes').run();
    expect(await ask()).toMatchObject({ refusal: 'version_not_found' });
  });

  it('is said by the restore as no such version, or a tab that is no longer a PDF’s', async () => {
    const { r } = await earlier();
    const refused = {
      replaceOnQueue: async () => ({
        ok: false,
        judged: true,
        tabId: 't1',
        refusal: 'live_changes_moved',
      }),
    } as const;
    expect(await restoreEarlierPdfVersion(db.env, refused, PLACE, { id: 'v1' }, ADA)).toBe(
      'version_not_found',
    );
    expect(
      await restoreEarlierPdfVersion(
        db.env,
        r.tabs,
        { documentId: 'D', tabId: 't2' },
        { id: 'v1' },
        ADA,
      ),
    ).toBe('version_not_found');
  });

  it('restores a term whose changes never named their file, its pages unknown to the room', async () => {
    const r = room();
    await r.change(first, (doc) =>
      PdfThreads.begin(doc, 'm1', { id: 'c1', text: 'Note', at: 1, author }, null),
    );
    await r.versions.nameCurrent(PLACE, 'Unnamed file', ADA);
    expect(await r.replace('budget')).toMatchObject({ ok: true });
    expect(await r.versions.restore(PLACE, 'v1', ADA)).toMatchObject({ ok: true });
    expect(r.everyone).toContainEqual(
      expect.objectContaining({ kind: 'pdf-stored', reason: 'restored', pages: 0 }),
    );
  });
});

describe('what a PDF tab stands on', () => {
  it('names no file for a tab that is no PDF', async () => {
    expect(await PDF_VERSIONED.standing(db.env, { documentId: 'D', tabId: 't2' })).toEqual({
      term: 1,
      blob: null,
    });
  });

  // blob-store.md "Holds and retention": a named version keeps its previous version readable past its day.
  it('keeps an earlier file readable past its day while a named version is in its term', async () => {
    const r = room();
    await r.highlight('m1', first);
    await r.versions.nameCurrent(PLACE, 'Kept', ADA);
    expect(await r.replace('budget')).toMatchObject({ ok: true });
    const long = Date.now() + 400 * 86_400_000;
    expect(
      await documentBlobHold(db.env, 'D', first, { tabScope: null, versions: false }, long),
    ).toMatchObject({ tabId: 't1' });
  });
});

// blob-store.md "Holds and retention": a version holds every blob it names, in its term and in a later one.
describe('a picture only a version names', () => {
  const PICTURE = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  const DAY = 86_400_000;

  /** A stamp's picture in the version named "Paid", its stamp taken off again; and whether a sweep days on keeps it. */
  async function pictureInAVersion() {
    const r = room();
    const picture = await storeBlob(db.env, PICTURE);
    await r.change(first, (doc) => {
      PdfLiveChanges.setStored(doc, { blob: first, pages: 2 });
      PdfLiveChanges.addMark(
        doc,
        Mark.stamp({
          ...{
            id: 'paid',
            page: PageName.ofObject(4),
            rect: [100, 300, 200, 350],
            lines: ['Paid'],
          },
          stamp: 'custom-0b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b6a',
          picture: { key: picture, type: 'png', width: 4, height: 2 },
          ...{ colour: '#000000', opacity: 1, author: 'Ada', createdAt: 1_795_000_000_000 },
        })!,
      );
    });
    await r.versions.nameCurrent(PLACE, 'Paid', ADA);
    await r.change(first, (doc) => PdfLiveChanges.removeMark(doc, 'paid'));
    const kept = async (days: number) => {
      await db.flush();
      await sweepBlobs(db.env, Date.now() + days * DAY);
      return (await heldBlob(db.env, 'ada', picture)) !== null;
    };
    return { r, picture, kept };
  }

  it('is kept for its restore, read by who may read versions, and goes with the version', async () => {
    const { r, picture, kept } = await pictureInAVersion();
    const readBy = (versions: boolean) =>
      documentBlobHold(db.env, 'D', picture, { tabScope: null, versions });

    expect(await kept(400)).toBe(true);
    expect(await readBy(true)).toEqual({ tabId: 't1', size: PICTURE.byteLength });
    expect(await readBy(false)).toBeNull();

    // The sweep of a far day took the file nothing held yet.
    await storeBlob(db.env, SECOND);
    expect(await r.replace('budget')).toMatchObject({ ok: true });
    expect(await kept(400)).toBe(true);

    db.sql.exec('DELETE FROM pdf_versions');
    expect(await kept(0)).toBe(true);
    expect(await kept(2)).toBe(false);
  });

  it('is kept by a version first asked after its file was replaced', async () => {
    const { r, picture, kept } = await pictureInAVersion();
    expect(await r.replace('budget')).toMatchObject({ ok: true });
    // Taken before versions said what they hold: the row does not say yet.
    db.sql.exec('UPDATE pdf_versions SET holds = NULL');
    expect(await kept(400)).toBe(true);
    expect(await versionHolds(db.env, PDF_VERSION_TABLES, 't1')).toEqual([picture]);
  });

  it('is held by no version whose term kept no changes, which no restore reads either', async () => {
    const { r } = await pictureInAVersion();
    expect(await r.replace('budget')).toMatchObject({ ok: true });
    db.sql.exec('DELETE FROM pdf_previous_changes; UPDATE pdf_versions SET holds = NULL');
    expect(await versionsTold(db.env, PDF_VERSION_HOLDS, 't1')).toBe(true);
    expect(await versionHolds(db.env, PDF_VERSION_TABLES, 't1')).toEqual([]);
    expect(await r.versions.restore(PLACE, 'v1', ADA)).toMatchObject({ ok: false });
  });
});

describe('a restore, as asked', () => {
  it('is read whole or not at all', () => {
    const whole = {
      kind: 'pdf-stored',
      tabId: 't1',
      from: first,
      reason: 'restored',
      version: 'v1',
      at: first,
    };
    expect(parsePdfStored(whole)).toEqual({ ...whole, kind: undefined });
    for (const broken of [
      { ...whole, tabId: 4 },
      { ...whole, version: '' },
      { ...whole, version: 7 },
      { ...whole, from: 'abc' },
      { ...whole, at: 'abc' },
    ])
      expect(parsePdfStored(broken)).toBeNull();
  });
});
