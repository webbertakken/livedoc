import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import {
  DATABASE_SIZES_KEPT_DAYS,
  DAY_GROWTH_TOLD_BYTES,
  deleteOldDatabaseSizes,
  watchDatabaseSize,
} from './database-size';
import { DATABASE_MAX_BYTES, KEPT_LIMITS } from './kept-limits';

// docs/specs/016-platform/kept-bytes.md "Webber hears of it" and "A database that fills".

const told = vi.hoisted(() => vi.fn(async (_env: unknown, _notice: { subject: string }) => true));
vi.mock('../worker-issues/operator-notice', () => ({ tellOperator: told }));

const MB = 1_000_000;
const NOW = Date.UTC(2026, 11, 20, 12);
const DAY = 86_400_000;

let db: SqliteD1;
let size: number;
beforeEach(() => {
  for (const level of ['info', 'warn'] as const)
    vi.spyOn(console, level).mockImplementation(() => {});
  told.mockClear();
  db = sqliteD1({ BETTER_AUTH_SECRET: 's'.repeat(40), APP_BASE_URL: 'https://docs.test' });
  size = 9 * MB;
  // The size is D1's to say, so a test says it in D1's place.
  const prepare = db.env.DB.prepare.bind(db.env.DB);
  db.env.DB.prepare = (query: string) => {
    const statement = prepare(query);
    if (!query.includes('FROM database_sizes')) return statement;
    const all = statement.all.bind(statement);
    return Object.assign(statement, {
      all: async () => ({ ...(await all()), meta: { size_after: size } }),
    });
  };
});
afterEach(() => vi.restoreAllMocks());

const look = async (bytes: number, now = NOW) => {
  size = bytes;
  await watchDatabaseSize(db.env, now);
};
const subjects = () => told.mock.calls.map(([, notice]) => notice.subject);
const closedTo = () =>
  db.sql.prepare("SELECT closed_to FROM kept_limits WHERE store = 'database'").get()!.closed_to;

describe('the database’s size', () => {
  it('is quiet about a normal day, and writes no more than its day', async () => {
    await look(9 * MB);
    const changes = () => Number(db.sql.prepare('SELECT total_changes() AS n').get()!.n);
    const before = changes();
    for (let minute = 1; minute < 5; minute++) await look(9 * MB + minute, NOW + minute * 60_000);
    expect(changes()).toBe(before);
    await look(12 * MB, NOW + DAY);
    expect(told).not.toHaveBeenCalled();
    expect(
      db.sql.prepare('SELECT day, first_bytes, last_bytes FROM database_sizes').all(),
    ).toMatchObject([
      { day: '2026-12-20', first_bytes: 9 * MB, last_bytes: 9 * MB },
      { day: '2026-12-21', first_bytes: 9 * MB, last_bytes: 12 * MB },
    ]);
  });

  it('is told once for each mark it passes, and again after it fell below', async () => {
    const past = 0.21 * DATABASE_MAX_BYTES;
    await look(past - 0.02 * DATABASE_MAX_BYTES, NOW - DAY);
    told.mockClear();
    for (const now of [NOW, NOW + 60_000, NOW + 2 * 60_000]) await look(past, now);
    expect(subjects()).toContain('The database of LiveDoc is past 20 percent');
    expect(subjects().filter((s) => s.includes('percent'))).toHaveLength(1);
    await look(0.15 * DATABASE_MAX_BYTES, NOW + 3 * 60_000);
    await look(past, NOW + 4 * 60_000);
    expect(subjects().filter((s) => s.includes('percent'))).toHaveLength(2);
  });

  it('is told of a day that adds far more than the days before it, once', async () => {
    await look(9 * MB, NOW - DAY);
    await look(12 * MB, NOW - DAY + 60_000);
    await look(12 * MB + DAY_GROWTH_TOLD_BYTES + MB);
    await look(20 * MB + DAY_GROWTH_TOLD_BYTES, NOW + 60_000);
    expect(subjects()).toEqual(['The database of LiveDoc grew by 51 MB today']);
  });

  it('closes the database to large additions, of guests first and then of all, and opens it again', async () => {
    await look(0.39 * DATABASE_MAX_BYTES);
    expect(closedTo()).toBe('none');
    await look(0.41 * DATABASE_MAX_BYTES);
    expect(closedTo()).toBe('guests');
    await look(0.71 * DATABASE_MAX_BYTES);
    expect(closedTo()).toBe('everyone');
    await look(0.2 * DATABASE_MAX_BYTES);
    expect(closedTo()).toBe('none');
  });

  it('says nothing where D1 does not', async () => {
    await look(Number.NaN);
    expect(db.sql.prepare('SELECT COUNT(*) AS n FROM database_sizes').get()!.n).toBe(0);
  });

  it('is kept for a while', async () => {
    await look(9 * MB, NOW - (DATABASE_SIZES_KEPT_DAYS + 1) * DAY);
    await look(9 * MB);
    expect(await deleteOldDatabaseSizes(db.env, NOW - DATABASE_SIZES_KEPT_DAYS * DAY)).toBe(1);
  });
});

describe('the ceilings of a deployment', () => {
  const limits = () => db.sql.prepare("SELECT * FROM kept_limits WHERE store = 'database'").get();

  it('hold a guest to no less than an account where nobody can sign in', async () => {
    db.env.BETTER_AUTH_SECRET = undefined;
    await look(9 * MB);
    expect(limits()).toMatchObject({
      guest_bytes: KEPT_LIMITS.database.accountBytes,
      network_day_bytes: null,
      guests_day_bytes: null,
    });
  });
});
