import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  readTextDocumentFile,
  sameWriting,
  textDocumentWritingDigest,
} from '@livedoc/text-documents';
import { FLUSH_IDLE_MS } from '../document-room/room-content';
import { ROOM_EDITS_KEY, readRoomEdits } from '../document-room/room-edits';
import { NETWORK_T0, roomNetwork, tabSeed } from '../test-room-network';
import { rows } from '../sheets-migration/test-sheet-migration-room';
import { PAGES_RUN_QUIET_MS, type PagesRunSeed } from './pages-migration-run';

// docs/specs/034-text-documents/migration.md "The run", "The way back": a room's two asks, its refusals, its checks,
// and the way back, exact.

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NETWORK_T0);
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const BOX = { id: 'box', type: 'shape', shape: 'square', x: 5, y: 5, width: 40, height: 40 };
const ARTICLE = {
  style: { look: 'classic' },
  blocks: [
    { id: 't', type: 'paragraph', style: 'title', runs: [{ text: 'Launch plan' }] },
    { id: 'p', type: 'paragraph', runs: [{ text: 'We ship in March.' }] },
    { id: 'l', type: 'list', list: 'todo', checked: true, runs: [{ text: 'Price it' }] },
  ],
};
const PAGES_TAB = {
  id: 'p',
  name: 'Brief',
  extra: {
    opensIn: 'pages',
    elements: [BOX],
    pages: [
      { id: 'i1', orientation: 'landscape', kind: 'infographic' },
      { id: 'a1', orientation: 'portrait', kind: 'article', flow: 'f' },
    ],
    articles: { f: ARTICLE },
  },
};

async function pagesRoom(tabs: Parameters<typeof tabSeed>[0]) {
  const net = roomNetwork(['A']);
  const handle = net.room('A');
  expect(await handle.room.create('A', tabSeed(tabs))).toMatchObject({ ok: true });
  vi.setSystemTime(NETWORK_T0 + FLUSH_IDLE_MS + 1);
  await handle.room.alarm();
  vi.setSystemTime(NETWORK_T0 + FLUSH_IDLE_MS + 1 + PAGES_RUN_QUIET_MS);
  return handle;
}

// A write from outside, as the room records one (room-edits.ts): the test room's storage is a map.
const editAt = (kv: Map<string, unknown>, at: number) =>
  kv.set(ROOM_EDITS_KEY, { count: readRoomEdits(kv as never).count + 1, at });

const tabData = (sql: Parameters<typeof rows>[0], id: string) =>
  JSON.parse(String(rows(sql, 'SELECT data FROM tabs WHERE id = ?', id)[0]!.data)) as Record<
    string,
    unknown
  >;

async function seedOf(handle: Awaited<ReturnType<typeof pagesRoom>>): Promise<PagesRunSeed> {
  const asked = await handle.room.pagesMigrationRun('A', 'Doc');
  if (asked.outcome !== 'seed') throw new Error(JSON.stringify(asked));
  return asked.seed;
}

const made = (seed: PagesRunSeed) => ({
  made: seed.articles.map((a) => ({ articleId: a.articleId, documentId: 'text-1', name: a.name })),
  edits: seed.edits,
});

describe('a room’s Pages migration run', () => {
  it('first answers each article as its text document’s file, writing nothing', async () => {
    const handle = await pagesRoom([{ id: 'c' }, PAGES_TAB]);
    const before = rows(handle.sql, 'SELECT id, data, rev FROM tabs ORDER BY id');
    const seed = await seedOf(handle);
    expect(seed.articles).toHaveLength(1);
    const [article] = seed.articles;
    expect(article).toMatchObject({ articleId: 'f', name: 'Launch plan' });
    const read = await readTextDocumentFile(article!.file);
    if (!read.ok) throw new Error('unreadable');
    expect(sameWriting(textDocumentWritingDigest(read.document), article!.writing)).toBe(true);
    expect(article!.writing.paragraphs).toEqual(['Launch plan', 'We ship in March.', 'Price it']);
    expect(rows(handle.sql, 'SELECT id, data, rev FROM tabs ORDER BY id')).toEqual(before);
  });

  it('lands the tabs: no pages or articles, every element kept, a Link card, Structured, the record', async () => {
    const handle = await pagesRoom([PAGES_TAB]);
    const seed = await seedOf(handle);
    const landed = await handle.room.pagesMigrationRun('A', 'Doc', made(seed));
    expect(landed).toMatchObject({
      outcome: 'migrated',
      counts: { tabs: 1, articles: 1, articlePages: 1, infographicPages: 1 },
    });
    const data = tabData(handle.sql, 'p');
    expect(data).not.toHaveProperty('pages');
    expect(data).not.toHaveProperty('articles');
    expect(data).not.toHaveProperty('opensIn');
    const elements = data.elements as { id: string; type: string; link?: unknown }[];
    expect(elements[0]).toEqual(BOX);
    expect(elements[1]).toMatchObject({
      type: 'link-card',
      link: { kind: 'document', documentId: 'text-1', name: 'Launch plan' },
    });
    expect(data.pagesRetired).toEqual({
      articles: [{ title: 'Launch plan', documentId: 'text-1' }],
      otherPages: 1,
    });
    // Once run, it is never run again.
    expect(await handle.room.pagesMigrationRun('A', 'Doc')).toMatchObject({ outcome: 'none' });
  });

  it('puts the tabs back exactly, once', async () => {
    const handle = await pagesRoom([{ id: 'c' }, PAGES_TAB]);
    const before = rows(handle.sql, 'SELECT id, name, data FROM tabs ORDER BY id');
    const order = rows(handle.sql, 'SELECT tab_id, order_index FROM document_tabs ORDER BY tab_id');
    await handle.room.pagesMigrationRun('A', 'Doc', made(await seedOf(handle)));
    expect(await handle.room.pagesMigrationRestore('A')).toMatchObject({
      outcome: 'restored',
      tabs: 1,
    });
    const after = rows(handle.sql, 'SELECT id, name, data FROM tabs ORDER BY id');
    expect(after.map((r) => [r.id, r.name, JSON.parse(String(r.data))])).toEqual(
      before.map((r) => [r.id, r.name, JSON.parse(String(r.data))]),
    );
    expect(
      rows(handle.sql, 'SELECT tab_id, order_index FROM document_tabs ORDER BY tab_id'),
    ).toEqual(order);
    expect(await handle.room.pagesMigrationRestore('A')).toMatchObject({ outcome: 'none' });
  });

  it('answers none for a document without pages', async () => {
    const handle = await pagesRoom([{ id: 'c', label: 'Hi' }]);
    expect(await handle.room.pagesMigrationRun('A', 'Doc')).toMatchObject({ outcome: 'none' });
  });

  it('refuses an article with a zone by name, changing nothing', async () => {
    const zoned = {
      ...PAGES_TAB,
      extra: {
        ...PAGES_TAB.extra,
        articles: {
          f: { blocks: [{ id: 'z', type: 'zone', zone: 'object', width: 10, height: 10 }] },
        },
      },
    };
    const handle = await pagesRoom([zoned]);
    const before = rows(handle.sql, 'SELECT data FROM tabs');
    expect(await handle.room.pagesMigrationRun('A', 'Doc')).toMatchObject({
      outcome: 'failed',
      reason: 'check=zones',
    });
    expect(rows(handle.sql, 'SELECT data FROM tabs')).toEqual(before);
  });

  it('plans only a quiet room', async () => {
    const handle = await pagesRoom([PAGES_TAB]);
    editAt(handle.kv as Map<string, unknown>, Date.now() - 1);
    expect(await handle.room.pagesMigrationRun('A', 'Doc')).toMatchObject({
      outcome: 'failed',
      reason: 'busy',
    });
  });

  it('fails a landing written to since its seed (check=edited), and one that misses an article (check=plan)', async () => {
    const handle = await pagesRoom([PAGES_TAB]);
    const seed = await seedOf(handle);
    const before = rows(handle.sql, 'SELECT data FROM tabs');
    expect(
      await handle.room.pagesMigrationRun('A', 'Doc', { made: [], edits: seed.edits }),
    ).toMatchObject({ outcome: 'failed', reason: 'check=plan' });
    editAt(handle.kv as Map<string, unknown>, Date.now());
    expect(await handle.room.pagesMigrationRun('A', 'Doc', made(seed))).toMatchObject({
      outcome: 'failed',
      reason: 'check=edited',
    });
    expect(rows(handle.sql, 'SELECT data FROM tabs')).toEqual(before);
    expect(rows(handle.sql, 'SELECT * FROM pages_migration_backup')).toEqual([]);
  });
});
