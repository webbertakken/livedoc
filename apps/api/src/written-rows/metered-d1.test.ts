import { describe, expect, it } from 'vitest';
import { sqliteD1 } from '../test-sqlite-d1';
import { withReadRetry } from '../safe-read-retry';
import type { Env } from '../types';
import { withMeteredRows } from './metered-d1';
import { Payer } from './payer';
import { underTally, type RowTally } from './tally';

// docs/specs/016-platform/written-rows.md "Counting": D1's own count, whichever way a statement is asked.

function counted(admits: 'go' | 'skip' = 'go') {
  const { env, sql } = sqliteD1({ WRITTEN_ROWS_LEDGER: {} } as unknown as Partial<Env>);
  sql.exec('CREATE TABLE things (id TEXT PRIMARY KEY, n INTEGER)');
  let rows = 0;
  let asked = 0;
  const tally: RowTally = {
    payer: Payer.house,
    add: (more) => void (rows += more),
    admit: async () => (asked++, admits),
    reserve: async () => {},
  };
  const { DB } = withReadRetry(withMeteredRows(env as Env));
  return {
    DB,
    kept: () => Number(sql.prepare('SELECT COUNT(*) AS n FROM things').get()!.n),
    under: <T>(work: () => Promise<T>) => underTally(tally, work),
    rows: () => rows,
    asked: () => asked,
  };
}

const INSERT = 'INSERT INTO things (id, n) VALUES (?, ?)';

describe('D1 with its rows counted', () => {
  it('counts a write asked as run, all, first, raw and in a batch', async () => {
    const { DB, under, rows } = counted();
    await under(async () => {
      await DB.prepare(INSERT).bind('a', 1).run();
      await DB.prepare(INSERT).bind('b', 2).all();
      const first = DB.prepare(`${INSERT} RETURNING id, n`).bind('c', 3);
      expect(await first.first()).toEqual({ id: 'c', n: 3 });
      expect(await DB.prepare(`${INSERT} RETURNING id, n`).bind('d', 4).first('n')).toBe(4);
      expect(await DB.prepare(`${INSERT} RETURNING id, n`).bind('e', 5).raw()).toEqual([['e', 5]]);
      const raw = DB.prepare(`${INSERT} RETURNING id`).bind('f', 6);
      expect(await raw.raw({ columnNames: true })).toEqual([['id'], ['f']]);
      await DB.batch([
        DB.prepare(INSERT).bind('g', 7),
        DB.prepare(INSERT).bind('h', 8),
        DB.prepare('SELECT * FROM things'),
      ]);
    });
    expect(rows()).toBe(8);
  });

  it('asks nothing and counts nothing for a read', async () => {
    const { DB, under, rows, asked } = counted();
    await under(async () => {
      await DB.prepare('SELECT * FROM things').all();
      await DB.batch([DB.prepare('SELECT * FROM things')]);
    });
    expect([rows(), asked()]).toEqual([0, 0]);
  });

  it("leaves out a paused read's own bookkeeping", async () => {
    const { DB, under, kept, rows } = counted('skip');
    await under(async () => {
      expect((await DB.prepare(INSERT).bind('a', 1).run()).meta.changes).toBe(0);
      expect(await DB.prepare(`${INSERT} RETURNING id`).bind('b', 1).first()).toBeNull();
      expect(await DB.batch([DB.prepare(INSERT).bind('c', 1)])).toHaveLength(1);
    });
    expect([kept(), rows()]).toEqual([0, 0]);
  });

  it('is plain D1 where nobody is being worked for', async () => {
    const { DB, kept, rows } = counted();
    await DB.prepare(INSERT).bind('a', 1).run();
    expect([kept(), rows()]).toEqual([1, 0]);
  });
});
