import { describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { sqliteD1 } from '../test-sqlite-d1';
import { KEPT_LIMITS, SMALL_BYTES } from './kept-limits';
import { KEPT_TABLES } from './kept-tables';
import { keptTriggers } from './kept-triggers';

// Every table of the shared database has an answer to "what stops a stranger from filling it"
// (docs/specs/016-platform/kept-bytes.md "Every table has an answer").

const names = (sql: DatabaseSync, query: string): string[] =>
  sql
    .prepare(query)
    .all()
    .map((row) => String(row.name));

// Tables only a person at the keyboard, a migration or a sweep writes.
const SERVERS_OWN =
  /^(?:_cf|sqlite_|d1_|content_search_fts|.*migration|content_moves|summary_refreshes|telemetry_summary)/;

describe('every D1 table', () => {
  const { sql } = sqliteD1({}, { keepD1Content: true });
  const tables = names(sql, "SELECT name FROM sqlite_master WHERE type = 'table'").filter(
    (name) => !SERVERS_OWN.test(name),
  );
  // Content that lives in each document's own room; D1's copies are read by the move into rooms alone.
  const IN_ROOMS = [
    'agent_changeset_parts',
    'agent_changesets',
    'image_refs',
    'image_refs_backfill',
    'tab_stats',
    'plan_board_statuses',
    'sheet_refs',
    'sheet_cells',
    'sheets',
    'items',
    'document_tabs',
    'tabs',
    'collab_index_state',
  ];

  it('says what bounds it', () => {
    const unanswered = tables.filter((name) => !(name in KEPT_TABLES) && !IN_ROOMS.includes(name));
    expect(unanswered).toEqual([]);
  });

  it('is there: no answer is about a table that has gone', () => {
    expect(Object.keys(KEPT_TABLES).filter((name) => !tables.includes(name))).toEqual([]);
  });

  it('carries the triggers its answer asks for, word for word', () => {
    const inDatabase = new Map(
      sql
        .prepare(
          "SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'kept\\_%' ESCAPE '\\' AND name <> 'kept_changes_counted'",
        )
        .all()
        .map((row) => [String(row.name), `${String(row.sql)};`]),
    );
    // A difference is a table rebuilt or a list changed: scripts/kept-migration.ts writes the migration that mends it.
    expect(inDatabase).toEqual(keptTriggers());
  });
});

describe('the ceilings', () => {
  it('are the same in the migration as in the code', () => {
    const { sql } = sqliteD1();
    for (const store of Object.keys(KEPT_LIMITS) as (keyof typeof KEPT_LIMITS)[]) {
      const row = sql.prepare('SELECT * FROM kept_limits WHERE store = ?').get(store)!;
      expect({ ...row }).toEqual({
        store,
        guest_bytes: KEPT_LIMITS[store].guestBytes,
        account_bytes: KEPT_LIMITS[store].accountBytes,
        network_day_bytes: KEPT_LIMITS[store].networkDayBytes,
        guests_day_bytes: KEPT_LIMITS[store].guestsDayBytes,
        new_accounts_day_bytes: KEPT_LIMITS[store].newAccountsDayBytes,
        small_bytes: SMALL_BYTES,
        closed_to: 'none',
      });
    }
  });
});
