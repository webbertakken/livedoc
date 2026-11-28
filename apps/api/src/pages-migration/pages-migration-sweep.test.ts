import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sqliteD1 } from '../test-sqlite-d1';
import type { Env } from '../types';
import { NO_PAGES_COUNTS, type PagesRoomPlan } from './pages-migration-count';
import {
  PAGES_DRY_BATCH,
  PAGES_DRY_RETRY_MS,
  sweepPagesMigrationDry,
} from './pages-migration-sweep';

// docs/specs/034-text-documents/migration.md "Running it": off unless PAGES_MIGRATION is `dry`; then documents not
// counted yet, oldest first, at most PAGES_DRY_BATCH a run, each written to D1 as counts; a failure named and tried
// again after an hour; nothing to do, nothing asked.

const NOW = 1_700_000_000_000;
const counted: PagesRoomPlan = {
  room: 'room-a',
  kind: 'pages',
  counts: {
    ...NO_PAGES_COUNTS,
    tabsWithPages: 1,
    tabsOpeningInPages: 1,
    pagesArticle: 2,
    pagesSlide: 3,
    articles: 1,
    articleBlocks: 9,
    objectZones: 1,
    noteThreads: 2,
    textDocuments: 1,
  },
};

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

function setup(mode: string | undefined, answer: (id: string) => Promise<PagesRoomPlan>) {
  const d1 = sqliteD1({}, { keepD1Content: true });
  const asked: string[] = [];
  const env = {
    ...d1.env,
    PAGES_MIGRATION: mode,
    DOCUMENT_ROOM: {
      idFromName: (id: string) => id,
      get: (id: string) => ({
        pagesMigrationDry: async (doc: string) => {
          asked.push(doc);
          return answer(id);
        },
      }),
    },
  } as unknown as Env;
  const add = (id: string, createdAt: number) =>
    d1.sql
      .prepare(
        'INSERT INTO documents (id, owner_id, name, saved_at, created_at) VALUES (?, ?, ?, 1, ?)',
      )
      .run(id, 'o', `Doc ${id}`, createdAt);
  const rows = () =>
    d1.sql.prepare('SELECT * FROM pages_migration_plans ORDER BY document_id').all() as Record<
      string,
      unknown
    >[];
  return { env, asked, add, rows };
}

describe('sweepPagesMigrationDry', () => {
  it.each([[undefined], ['off'], ['run']])('asks no room while the switch is %s', async (mode) => {
    const s = setup(mode, async () => counted);
    s.add('a', 1);
    expect(await sweepPagesMigrationDry(s.env, NOW)).toEqual({ found: 0, counted: 0, failed: 0 });
    expect(s.asked).toEqual([]);
    expect(s.rows()).toEqual([]);
  });

  it('counts each document once, oldest first, and writes its counts and nothing else', async () => {
    const s = setup('dry', async (id) =>
      id === 'b' ? { kind: 'none', counts: NO_PAGES_COUNTS, room: 'room-b' } : counted,
    );
    s.add('b', 2);
    s.add('a', 1);
    expect(await sweepPagesMigrationDry(s.env, NOW)).toEqual({ found: 2, counted: 2, failed: 0 });
    expect(s.asked).toEqual(['a', 'b']);
    expect(s.rows()[0]).toEqual({
      document_id: 'a',
      kind: 'pages',
      tabs_with_pages: 1,
      tabs_opening_in_pages: 1,
      pages_unchosen: 0,
      pages_infographic: 0,
      pages_article: 2,
      pages_slide: 3,
      pages_logo: 0,
      pages_wireframe: 0,
      articles: 1,
      article_blocks: 9,
      object_zones: 1,
      drawing_zones: 0,
      note_threads: 2,
      text_documents: 1,
      planned_at: NOW,
      error: null,
      room_id: 'room-a',
    });
    expect(s.rows()[1]).toMatchObject({ document_id: 'b', kind: 'none', articles: 0 });
    expect(console.info).toHaveBeenCalledWith(
      '[migrate-pages] dry a kind=pages articles=1 pages=5 tabs=1 room=room-a',
    );
    expect(await sweepPagesMigrationDry(s.env, NOW + 1)).toEqual({
      found: 0,
      counted: 0,
      failed: 0,
    });
  });

  it(`counts at most ${PAGES_DRY_BATCH} a run`, async () => {
    const s = setup('dry', async () => counted);
    for (let i = 0; i < PAGES_DRY_BATCH + 3; i++) s.add(`d${String(i).padStart(3, '0')}`, i);
    expect((await sweepPagesMigrationDry(s.env, NOW)).found).toBe(PAGES_DRY_BATCH);
    expect((await sweepPagesMigrationDry(s.env, NOW)).found).toBe(3);
  });

  it('names a failure, and tries it again only after an hour', async () => {
    let fail = true;
    const s = setup('dry', async () => {
      if (fail) throw new TypeError('room gone');
      return counted;
    });
    s.add('a', 1);
    expect(await sweepPagesMigrationDry(s.env, NOW)).toEqual({ found: 1, counted: 0, failed: 1 });
    expect(s.rows()[0]).toMatchObject({
      kind: 'failed',
      error: 'TypeError',
      articles: 0,
      room_id: null,
    });
    expect(console.error).toHaveBeenCalledWith(
      '[migrate-pages] failed a TypeError',
      expect.any(TypeError),
    );
    fail = false;
    expect((await sweepPagesMigrationDry(s.env, NOW + PAGES_DRY_RETRY_MS - 1)).found).toBe(0);
    expect(await sweepPagesMigrationDry(s.env, NOW + PAGES_DRY_RETRY_MS + 1)).toEqual({
      found: 1,
      counted: 1,
      failed: 0,
    });
    expect(s.rows()[0]).toMatchObject({ kind: 'pages', error: null });
  });
});
