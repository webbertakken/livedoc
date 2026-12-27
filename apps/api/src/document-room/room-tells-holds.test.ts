import { afterEach, beforeEach, expect, it, describe, vi } from 'vitest';
import { NETWORK_T0, roomNetwork, tabSeed } from '../test-room-network';
import { DOCUMENT_SCHEMA_VERSION } from './document-schema';
import { FLUSH_MIN_GAP_MS } from './room-content';

// docs/specs/009-elements/images.md "Asking the rooms": a room asked what its document holds tells it now, from its own
// alarm, one that slept through a release included.

let now = NETWORK_T0;
beforeEach(() => {
  now = NETWORK_T0;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
  for (const kind of ['info', 'log'] as const) vi.spyOn(console, kind).mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const later = (ms = FLUSH_MIN_GAP_MS) => vi.setSystemTime((now += ms));

async function toldRoom() {
  const handle = roomNetwork(['A']).room('A');
  await handle.room.create('A', tabSeed([{ id: 't' }]));
  later();
  await handle.room.alarm();
  expect(await handle.room.tellHolds('A')).toBe(true);
  return handle;
}

const versionOf = (tab: string) => `
  INSERT INTO text_document_versions (tab_id, seq, id, kind, taken_at, state_vector, deletions, editors, deleted_by, bytes)
  VALUES ('${tab}', 1, 'v1', 'named', 1, x'00', x'0000', '[]', '{}', 1);`;

describe('a room asked what it holds', () => {
  it('drains at once when a version has not said, and answers once it has', async () => {
    const { room, sql, alarms } = await toldRoom();
    sql.exec(`${versionOf('t')} DELETE FROM outbox;`);

    expect(await room.tellHolds('A')).toBe(false);
    expect(alarms()).toBe(now);
    await room.alarm();

    expect(await room.tellHolds('A')).toBe(true);
    expect(sql.prepare('SELECT holds FROM text_document_versions').get()!.holds).toBe('[]');
  });

  it('queues a PDF tab whose versions have not said', async () => {
    const { room, sql } = await toldRoom();
    sql.exec(
      `${versionOf('t').replace('text_document_versions', 'pdf_versions')} DELETE FROM outbox;`,
    );

    expect(await room.tellHolds('A')).toBe(false);

    expect(
      sql
        .prepare('SELECT kind, key FROM outbox')
        .all()
        .map((row) => ({ ...row })),
    ).toEqual([{ kind: 'tab', key: 't' }]);
  });

  it('tells what it stored before versions did, woken after the release', async () => {
    const { sql, wake, alarms } = await toldRoom();
    sql.exec(`
      DROP TRIGGER outbox_text_version_insert; DROP TRIGGER outbox_text_version_delete;
      DROP TRIGGER outbox_history_cell_picture_gone; DROP TRIGGER outbox_history_sheet_picture_gone;
      DROP TRIGGER outbox_pages_backup_gone; DROP INDEX sheet_history_cells_pictures;
      ALTER TABLE text_document_versions DROP COLUMN holds;
      ALTER TABLE pdf_versions DROP COLUMN holds;
      UPDATE _document_schema SET version = ${DOCUMENT_SCHEMA_VERSION - 1};
      ${versionOf('t')}`);
    const room = wake();

    expect(await room.tellHolds('A')).toBe(false);
    expect(alarms()).toBe(now);
    await room.alarm();

    expect(await room.tellHolds('A')).toBe(true);
    expect(sql.prepare('SELECT holds FROM text_document_versions').get()!.holds).toBe('[]');
  });
});
