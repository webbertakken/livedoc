// docs/specs/009-elements/images.md "What holds an image", "Retention": a version put back shows its pictures, however
// long ago they were uploaded and taken out; what lets go of a picture gives it its grace from then; and a picture
// taken out is served to nobody who may not read the versions.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { base64OfBytes, TextDocumentState } from '@livedoc/text-documents';
import { showGalleryPictures } from '@livedoc/text-documents/testing/gallery-pictures';
import { SHEET_VERSION_KEEP_ALL_DAYS } from '@livedoc/sheets';
import { deleteOldUnusedImages } from '../db/image-retention';
import { imageUsageByOwner } from '../db/images';
import { upsertTab } from '../db/tabs';
import { tabWith } from '../db/test-image-fixtures';
import { drainOutbox } from '../document-room/document-outbox';
import { UNUSED_IMAGE_RETENTION_MS } from '../image-refs/retention';
import { appendLiveTabUpdate, storedUpdates } from '../live-tabs/live-tab-store';
import { RoomLiveTabVersions, type VersionCaps } from '../live-versions/room-live-tab-versions';
import { handleDocuments } from '../routes/documents';
import { handleImages } from '../routes/images';
import { makeTestRouteContext } from '../routes/test-route-context';
import { workbookKit } from '../routes/workbook-test-kit';
import { maintainSheetHistory } from '../sheet-history/trim';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { TEXT_DOCUMENT_LIVE_TAB } from '../text-documents/text-document-live-tab';
import {
  TEXT_DOCUMENT_VERSION_HOLDS,
  TEXT_DOCUMENT_VERSIONED,
} from '../text-documents/text-document-versions';
import type { Env } from '../types';
import { askUntoldHolds } from './untold-holds';

const DAY = 86_400_000;
const PLACE = { documentId: 'D', tabId: 't1' };
const ADA = { key: 'k-ada', name: 'Ada', color: '#1a73e8' };

beforeEach(() => {
  for (const kind of ['info', 'warn', 'log'] as const)
    vi.spyOn(console, kind).mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

/** An image store of the database's: uploads of long ago, and the nightly sweep. */
function imageStore(db: SqliteD1) {
  const kept = new Set<string>();
  (db.env as Env).IMAGES = {
    delete: async (ids: string[]) => ids.forEach((id) => kept.delete(id)),
    get: async (id: string) =>
      kept.has(id) ? { body: 'bytes', httpMetadata: {}, httpEtag: `"${id}"` } : null,
  } as unknown as R2Bucket;
  const sweepAt = async (now: number) => {
    await db.flush();
    await deleteOldUnusedImages(db.env, now - UNUSED_IMAGE_RETENTION_MS);
    return [...kept].sort();
  };
  return {
    upload: (...ids: string[]) => {
      for (const id of ids) {
        kept.add(id);
        db.sql
          .prepare(
            "INSERT INTO images (id, owner_id, content_type, byte_size, width, height, sha256, created_at) VALUES (?1, 'owner', 'image/png', 1, 1, 1, ?1, ?2)",
          )
          .run(id, Date.now() - 400 * DAY);
      }
    },
    /** What is left after tonight's sweep. */
    tonight: () => sweepAt(Date.now()),
    /** What is left after the sweep of the day every grace that runs now is over. */
    afterTheGrace: () => sweepAt(Date.now() + 31 * DAY),
  };
}

const create = async (db: SqliteD1, body: Record<string, unknown>, owner = 'owner') => {
  const pending: Promise<unknown>[] = [];
  const res = await handleDocuments(
    makeTestRouteContext('POST', '/api/documents', {
      env: db.env,
      owner,
      body,
      waitUntil: (p) => void pending.push(p),
    }),
  );
  await Promise.all(pending);
  expect(res.status).toBe(201);
};

const textDocument = (id: string, tabId: string) => ({
  id,
  name: id,
  tabs: [{ id: tabId, name: 'T', kind: 'text-document', elements: [] }],
});

async function textRoom(caps: Partial<VersionCaps> = {}) {
  const db = sqliteD1();
  const store = imageStore(db);
  await create(db, textDocument('D', 't1'));
  let now = Date.now();
  const stored = () => storedUpdates(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1');
  const versions = new RoomLiveTabVersions({
    env: db.env,
    versioned: {
      ...TEXT_DOCUMENT_VERSIONED,
      caps: { ...TEXT_DOCUMENT_VERSIONED.caps, everyUpdates: 1, ...caps },
    },
    storedUpdates: stored,
    storeUpdate: async (_place, update) => {
      await appendLiveTabUpdate(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1', update);
    },
    now: () => now,
  });
  const shows = async (...images: string[]) => {
    const doc = TextDocumentState.load(await stored());
    const before = TextDocumentState.stateVectorOf(TextDocumentState.encode(doc));
    showGalleryPictures(doc, images);
    const update = TextDocumentState.since(TextDocumentState.encode(doc), before);
    await appendLiveTabUpdate(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1', update);
    await versions.stored(PLACE, update, ADA);
  };
  return {
    db,
    store,
    versions,
    shows,
    shown: async () =>
      TextDocumentState.galleryImages(TextDocumentState.loadStanding(await stored())).sort(),
    tick: (ms: number) => (now += ms),
  };
}

describe('a text document’s versions', () => {
  it('bring their pictures back, the sweep of any night between', async () => {
    const r = await textRoom();
    r.store.upload('taken-out', 'stays', 'never-placed');
    await r.shows('taken-out', 'stays');
    const named = await r.versions.nameCurrent(PLACE, 'Sent to the client', ADA);
    await r.shows('stays');

    const left = await r.store.afterTheGrace();
    await r.versions.restore(PLACE, named.ok ? named.version.id : '', ADA);

    expect(left).toEqual(['stays', 'taken-out']);
    expect(await r.shown()).toEqual(['stays', 'taken-out']);
  });

  it('let go of a picture once the last version showing it is thinned away', async () => {
    const r = await textRoom({ keepAllDays: 0, autoMax: 1 });
    r.store.upload('taken-out');
    await r.shows('taken-out');
    expect(await r.store.afterTheGrace()).toEqual(['taken-out']);

    r.tick(3 * DAY);
    await r.shows();

    expect(await r.store.tonight()).toEqual(['taken-out']);
    expect(await r.store.afterTheGrace()).toEqual([]);
  });

  it('hold nothing once their document is purged, its pictures given their grace', async () => {
    const r = await textRoom();
    r.store.upload('taken-out', 'shown');
    await r.shows('taken-out');
    await r.shows('shown');
    expect(await r.store.afterTheGrace()).toEqual(['shown', 'taken-out']);

    r.db.sql.exec("DELETE FROM documents WHERE id = 'D'");

    expect(await r.store.tonight()).toEqual(['shown', 'taken-out']);
    expect(await r.store.afterTheGrace()).toEqual([]);
  });

  it('keep what D1 knows when one cannot be read, and are asked again', async () => {
    const r = await textRoom();
    r.store.upload('taken-out');
    await r.shows('taken-out');
    await r.db.flush();
    const broken = vi.spyOn(console, 'error').mockImplementation(() => {});
    const read = vi.spyOn(TEXT_DOCUMENT_VERSION_HOLDS, 'holdsAt').mockImplementation(() => {
      throw new RangeError('unreadable');
    });
    r.db.sql.exec("DELETE FROM text_document_versions WHERE tab_id = 't1'");
    await r.shows();

    expect(await r.store.afterTheGrace()).toEqual(['taken-out']);
    expect(broken).toHaveBeenCalledWith(
      expect.stringContaining('version-holds-failed tab=t1'),
      expect.anything(),
    );

    read.mockRestore();
    await askUntoldHolds(r.db.env, Date.now() + DAY);
    await r.db.flush();
    await askUntoldHolds(r.db.env, Date.now() + 2 * DAY);
    expect(await r.store.afterTheGrace()).toEqual([]);
  });
});

describe('a picture taken out', () => {
  it('has its thirty days from then, in a document that keeps no versions', async () => {
    const db = sqliteD1();
    const store = imageStore(db);
    store.upload('on-the-board');
    await create(db, { id: 'B', name: 'B', tabs: [{ id: 'b1', name: 'Board', elements: [] }] });
    await upsertTab(db.env, 'B', tabWith('b1', 'on-the-board'), 0);
    expect(await store.afterTheGrace()).toEqual(['on-the-board']);
    await upsertTab(db.env, 'B', tabWith('b1'), 0);

    expect(await store.tonight()).toEqual(['on-the-board']);
    expect(await store.afterTheGrace()).toEqual([]);
  });

  it('is served to who may read the versions, and to nobody below', async () => {
    const r = await textRoom();
    r.store.upload('taken-out', 'stays');
    await r.shows('taken-out', 'stays');
    await r.shows('stays');
    // Another text document tab of it, with a version of its own.
    await create(r.db, {
      ...textDocument('D', 't1'),
      tabs: [...textDocument('D', 't1').tabs, ...textDocument('D', 't2').tabs],
    });
    r.db.sql.exec(`
      INSERT INTO text_document_versions (tab_id, seq, id, kind, taken_at, state_vector, deletions, editors, deleted_by, bytes)
        VALUES ('t2', 1, 'of-t2', 'named', 1, x'00', x'0000', '[]', '{}', 1);
      UPDATE documents SET shareable = 1 WHERE id = 'D';
      INSERT INTO share_links (code, document_id, role, level, tab_id, created_at) VALUES
        ('EDIT', 'D', 'edit', NULL, NULL, 1), ('PART', 'D', 'view', 'participate', NULL, 1),
        ('VIEW', 'D', 'view', NULL, NULL, 1), ('EDITTAB', 'D', 'edit', NULL, 't1', 1),
        ('EDITT2', 'D', 'edit', NULL, 't2', 1);
    `);
    const status = async (code: string, image: string) =>
      (
        await handleImages(
          makeTestRouteContext('GET', `/api/images/${image}?d=D`, {
            env: r.db.env,
            owner: 'a-visitor',
            headers: { 'X-Share-Code': code },
          }),
        )
      ).status;
    const answers: Record<string, number[]> = {};
    for (const code of ['EDIT', 'EDITTAB', 'EDITT2', 'PART', 'VIEW'])
      answers[code] = [await status(code, 'stays'), await status(code, 'taken-out')];

    expect(answers).toEqual({
      EDIT: [200, 200],
      EDITTAB: [200, 200],
      EDITT2: [404, 404],
      PART: [200, 404],
      VIEW: [200, 404],
    });
  });

  it('is told apart in the gallery’s usage', async () => {
    const r = await textRoom();
    r.store.upload('taken-out', 'stays');
    await r.shows('taken-out', 'stays');
    await r.shows('stays');

    expect(await imageUsageByOwner(r.db.env, 'owner')).toEqual({
      stays: [{ id: 'D', name: 'D' }],
      'taken-out': [{ id: 'D', name: 'D', inVersions: true }],
    });
  });
});

describe('a spreadsheet’s history', () => {
  async function spreadsheet() {
    const kit = workbookKit();
    const store = imageStore(kit.sql);
    await kit.call({ path: '', body: kit.document('book', true) });
    const put = (col: number, i: unknown) =>
      kit.write('book', {
        kind: 'cells',
        cells: [{ r: kit.layout.rows[0]!, c: kit.layout.cols[col]!, i } as never],
      });
    const name = async (called: string) =>
      (
        await (
          await kit.call({ path: '/book/workbook/versions', body: { name: called } })
        ).json<{ version: { id: string } }>()
      ).version.id;
    return { kit, store, put, name };
  }

  it('brings a cell’s picture back, the sweep of any night between', async () => {
    const { kit, store, put, name } = await spreadsheet();
    store.upload('in-a-cell', 'stays', 'never-placed');
    await put(0, { img: { id: 'in-a-cell' } });
    await put(1, { img: { id: 'stays' } });
    const agreed = await name('Budget agreed');
    await put(0, { n: 5 });

    const left = await store.afterTheGrace();
    await kit.call({ path: `/book/workbook/versions/${agreed}` });

    expect(left).toEqual(['in-a-cell', 'stays']);
    const cells = (await kit.sheets('book')).flatMap((sheet) => sheet.cells);
    expect(cells.map((c) => (c.i as { img?: { id: string } }).img?.id).sort()).toEqual(left);
  });

  it('brings back a picture over the cells, and one on a sheet since deleted', async () => {
    const { kit, store, name } = await spreadsheet();
    store.upload('over-cells');
    const place = (objects: string) =>
      kit.sql.env.DOCUMENT_DB.prepare(
        "UPDATE sheets SET layout = json_set(layout, '$.objects', json(?)) WHERE document_id = 'book'",
      )
        .bind(objects)
        .run();
    await place('[{"id":"o1","kind":"image","imageId":"over-cells"}]');
    await name('With the logo');
    await place('[]');

    expect(await store.afterTheGrace()).toEqual(['over-cells']);

    await place('[{"id":"o1","kind":"image","imageId":"over-cells"}]');
    kit.sql.sql.exec("DELETE FROM tabs WHERE id = 'bookt'; DELETE FROM sheet_history_sheets");
    expect(await store.afterTheGrace()).toEqual(['over-cells']);
  });

  it('lets go of a picture with the last version that shows it', async () => {
    const { kit, store, put, name } = await spreadsheet();
    store.upload('in-a-cell');
    await put(0, { img: { id: 'in-a-cell' } });
    await name('First');
    await put(0, { n: 5 });
    await name('Second');
    expect(await store.afterTheGrace()).toEqual(['in-a-cell']);

    // Both become automatic versions of one long gone day: the newest stays.
    kit.sql.sql.exec("UPDATE sheet_versions SET kind = 'automatic', name = NULL, taken_at = 1");
    await maintainSheetHistory(kit.sql.env, 'book', (SHEET_VERSION_KEEP_ALL_DAYS + 9) * DAY);

    expect(await store.tonight()).toEqual(['in-a-cell']);
    expect(await store.afterTheGrace()).toEqual([]);
  });

  it('serves a version’s picture to an Editor, never on a link to one tab', async () => {
    const { kit, store, put, name } = await spreadsheet();
    store.upload('in-a-cell');
    await put(0, { img: { id: 'in-a-cell' } });
    await name('First');
    await put(0, { n: 5 });
    kit.sql.sql.exec(`
      UPDATE documents SET shareable = 1 WHERE id = 'book';
      INSERT INTO share_links (code, document_id, role, tab_id, created_at) VALUES
        ('EDIT', 'book', 'edit', NULL, 1), ('EDITTAB', 'book', 'edit', 'bookt', 1), ('VIEW', 'book', 'view', NULL, 1);
    `);
    const { makeTestRouteContext: context } = await import('../routes/test-route-context');
    const env = { ...kit.sql.env, DOCUMENT_ROOM: undefined } as unknown as Env;
    const statuses = await Promise.all(
      ['EDIT', 'EDITTAB', 'VIEW'].map(
        async (code) =>
          (
            await handleImages(
              context('GET', '/api/images/in-a-cell?d=book', {
                env,
                owner: 'a-visitor',
                headers: { 'X-Share-Code': code },
              }),
            )
          ).status,
      ),
    );

    expect(statuses).toEqual([200, 404, 404]);
  });
});

describe('a tab a migration put aside', () => {
  it('holds its pictures while its way back is kept', async () => {
    const db = sqliteD1();
    const store = imageStore(db);
    store.upload('in-the-article');
    await create(db, { id: 'A', name: 'A', tabs: [{ id: 'a1', name: 'Page', elements: [] }] });
    db.sql
      .prepare("INSERT INTO pages_migration_backup VALUES ('A', 'a1', 'Page', ?, 0, 1)")
      .run(JSON.stringify(tabWith('a1', 'in-the-article')));
    db.sql.exec("INSERT OR IGNORE INTO outbox (document_id, kind, key) VALUES ('A', 'images', '')");
    expect(await store.afterTheGrace()).toEqual(['in-the-article']);

    db.sql.exec('DELETE FROM pages_migration_backup');

    expect(await store.tonight()).toEqual(['in-the-article']);
    expect(await store.afterTheGrace()).toEqual([]);
  });
});

describe('a copy made by somebody else', () => {
  const served = async (db: SqliteD1, documentId: string, image: string) =>
    (
      await handleImages(
        makeTestRouteContext('GET', `/api/images/${image}?d=${documentId}`, {
          env: db.env,
          owner: 'ben',
        }),
      )
    ).status;

  it('of a version shows its pictures, and no other the source cannot serve', async () => {
    const r = await textRoom();
    r.store.upload('taken-out');
    r.db.sql.exec(
      "INSERT INTO images (id, owner_id, content_type, byte_size, width, height, sha256, created_at) VALUES ('elsewhere', 'someone', 'image/png', 1, 1, 1, 'x', 1)",
    );
    await r.shows('taken-out');
    await r.shows();
    r.db.sql.exec(`
      UPDATE documents SET shareable = 1 WHERE id = 'D';
      INSERT INTO share_links (code, document_id, role, created_at) VALUES ('EDIT', 'D', 'edit', 1);
    `);
    const copy = TextDocumentState.load();
    showGalleryPictures(copy, ['taken-out', 'elsewhere', 'data:image/png;base64,AA']);
    const state = base64OfBytes(TextDocumentState.encode(copy));
    const seeded = (id: string) => ({
      ...textDocument(id, `${id}1`),
      textDocuments: [{ tabId: `${id}1`, state }],
      imagesFrom: ['D'],
    });
    const make = (id: string, headers: Record<string, string>) =>
      handleDocuments(
        makeTestRouteContext('POST', '/api/documents', {
          env: r.db.env,
          owner: 'ben',
          body: seeded(id),
          headers,
        }),
      );

    expect((await make('copy', { 'X-Share-Code': 'EDIT' })).status).toBe(201);
    expect((await make('stolen', {})).status).toBe(201);

    expect(await served(r.db, 'copy', 'taken-out')).toBe(200);
    expect(await served(r.db, 'copy', 'elsewhere')).toBe(404);
    expect(await served(r.db, 'stolen', 'taken-out')).toBe(404);
  });

  it('of the document as it is shows the pictures of its writing', async () => {
    const r = await textRoom();
    r.store.upload('in-the-writing');
    await r.shows('in-the-writing');
    await r.db.flush();
    const { copyDocument } = await import('../db/documents');
    await copyDocument(r.db.env, 'D', 'copy', 'ben', 'Copy');

    expect(await served(r.db, 'copy', 'in-the-writing')).toBe(200);
  });
});

describe('a document whose room told before its versions did', () => {
  it('has its pictures wait until its room was asked, and told', async () => {
    const r = await textRoom();
    r.store.upload('taken-out', 'never-placed');
    await r.shows('taken-out');
    await r.shows();
    await r.db.flush();
    // As every document stood when the versions began to tell.
    r.db.sql.exec(`
      UPDATE text_document_versions SET holds = NULL;
      DELETE FROM document_images;
      UPDATE documents SET holds_ask_at = 0;
    `);
    const untold = await r.store.afterTheGrace();

    const first = await askUntoldHolds(r.db.env, Date.now());
    await drainOutbox(r.db.env, 'D');
    const second = await askUntoldHolds(r.db.env, Date.now() + DAY);

    expect(untold).toEqual(['never-placed', 'taken-out']);
    expect(first).toEqual({ asked: 1, told: 0, failed: 0 });
    expect(second).toEqual({ asked: 1, told: 1, failed: 0 });
    expect(await r.store.afterTheGrace()).toEqual(['taken-out']);
  });

  it('is asked again later when its room fails', async () => {
    const r = await textRoom();
    r.db.sql.exec('UPDATE documents SET holds_ask_at = 0');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failing = {
      ...r.db.env,
      DOCUMENT_ROOM: {
        idFromName: (id: string) => id,
        get: () => ({
          tellHolds: async () => {
            throw new Error('unreachable');
          },
        }),
      },
    } as unknown as Env;
    const now = Date.now();

    expect(await askUntoldHolds(failing, now)).toEqual({ asked: 1, told: 0, failed: 1 });
    expect(await askUntoldHolds(failing, now + 1)).toEqual({ asked: 0, told: 0, failed: 0 });
  });
});
