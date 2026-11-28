import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NETWORK_T0, roomNetwork, tabSeed } from '../test-room-network';
import { CONTENT_MOVE_KEY } from './content-move';
import { FLUSH_IDLE_MS } from './room-content';

// docs/specs/034-text-documents/migration.md "Running it": the Pages migration's dry run counts a room's pages through
// the read-only view the summaries' refresh reads by, so the room's storage is left as it was.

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

function dump(sql: DatabaseSync): string {
  const tables = sql
    .prepare("SELECT name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name")
    .all() as { name: string; sql: string | null }[];
  return JSON.stringify(
    tables.map((t) => [
      t.name,
      t.sql,
      t.sql?.startsWith('CREATE TABLE') ? sql.prepare(`SELECT * FROM "${t.name}"`).all() : null,
    ]),
  );
}

const PAGES_TAB = {
  id: 'p',
  name: 'Brief',
  extra: {
    opensIn: 'pages',
    pages: [
      { id: 'a1', orientation: 'portrait', kind: 'article', flow: 'f' },
      { id: 's1', orientation: 'landscape', kind: 'slide' },
    ],
    articles: { f: { blocks: [{ id: 'b', type: 'paragraph', runs: [{ text: 'Hi' }] }] } },
  },
};

async function quietRoom(tabs: Parameters<typeof tabSeed>[0]) {
  const net = roomNetwork(['A']);
  const handle = net.room('A');
  await handle.room.create('A', tabSeed(tabs));
  vi.setSystemTime(NETWORK_T0 + FLUSH_IDLE_MS + 1);
  await handle.room.alarm();
  await handle.room.alarm();
  return handle;
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('a room read for the Pages migration’s dry run', () => {
  it('counts the pages and articles, leaving a woken quiet room’s storage as it was', async () => {
    const { sql, kv, wake, storageWrites, alarms } = await quietRoom([{ id: 't' }, PAGES_TAB]);
    const before = { rows: dump(sql), kv: JSON.stringify([...kv]), alarm: alarms() };
    const writes = storageWrites();
    const room = wake();
    await settled();
    const plan = await room.pagesMigrationDry('A');
    await settled();
    expect(plan.kind).toBe('pages');
    // The room names itself, so its writes can be read apart from other rooms' in the analytics.
    expect(plan.room).toMatch(/\S/);
    expect(plan.counts).toMatchObject({
      tabsWithPages: 1,
      tabsOpeningInPages: 1,
      pagesArticle: 1,
      pagesSlide: 1,
      articles: 1,
      articleBlocks: 1,
      textDocuments: 1,
    });
    expect(storageWrites()).toBe(writes);
    expect({ rows: dump(sql), kv: JSON.stringify([...kv]), alarm: alarms() }).toEqual(before);
  });

  it('answers none for a document without pages', async () => {
    const { wake } = await quietRoom([{ id: 't', label: 'Hello' }]);
    const room = wake();
    await settled();
    expect((await room.pagesMigrationDry('A')).kind).toBe('none');
  });

  it('refuses a room whose content has not moved, moving nothing', async () => {
    const { sql, kv, wake, storageWrites } = await quietRoom([PAGES_TAB]);
    kv.delete(CONTENT_MOVE_KEY);
    const rows = dump(sql);
    const writes = storageWrites();
    const room = wake();
    await settled();
    await expect(room.pagesMigrationDry('A')).rejects.toMatchObject({ name: 'RoomNotReadyError' });
    expect(storageWrites()).toBe(writes);
    expect(dump(sql)).toBe(rows);
  });
});
