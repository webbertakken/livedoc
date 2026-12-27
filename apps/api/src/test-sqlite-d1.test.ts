import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyMigration, sqliteD1, type SqliteD1Options } from './test-sqlite-d1';

// docs/specs/003-system-architecture/testing.md "The migrations run once a test file".

afterEach(() => {
  vi.restoreAllMocks();
});

const schemaOf = (sql: DatabaseSync) =>
  ['sqlite_master', 'sqlite_temp_master'].flatMap((table) =>
    sql.prepare(`SELECT type, name, sql FROM ${table} ORDER BY type, name`).all(),
  );
const rowsOf = (sql: DatabaseSync, table: string) => sql.prepare(`SELECT * FROM ${table}`).all();
const SHAPES: SqliteD1Options[] = [{}, { keepD1Content: true }, { before: '0049' }];

describe('sqliteD1', () => {
  it.each(SHAPES)('gives a second database the tables and the rows of the first: %j', (opts) => {
    const first = sqliteD1({}, opts).sql;
    const second = sqliteD1({}, opts).sql;
    expect(schemaOf(first).length).toBeGreaterThan(50);
    expect(schemaOf(second)).toEqual(schemaOf(first));
    if (!opts.before) expect(rowsOf(second, 'kept_limits')).toEqual(rowsOf(first, 'kept_limits'));
  });

  it('tells its shapes apart', () => {
    const [rooms, content, older] = SHAPES.map((opts) =>
      JSON.stringify(schemaOf(sqliteD1({}, opts).sql)),
    );
    expect(new Set([rooms, content, older]).size).toBe(3);
  });

  it('gives each test a database of its own', () => {
    const [mine, yours] = [sqliteD1().sql, sqliteD1().sql];
    mine.exec('CREATE TABLE only_mine (id TEXT)');
    mine.exec('DELETE FROM kept_limits');
    const later = sqliteD1().sql;
    for (const sql of [yours, later]) {
      expect(rowsOf(sql, 'kept_limits').length).toBeGreaterThan(0);
      expect(() => rowsOf(sql, 'only_mine')).toThrow('no such table');
    }
  });

  it('holds every database to its foreign keys', () => {
    for (const { sql } of [sqliteD1(), sqliteD1()]) {
      expect(sql.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 });
    }
  });

  it('runs the migrations once for all the databases of a test file', () => {
    sqliteD1();
    const exec = vi.spyOn(DatabaseSync.prototype, 'exec');
    sqliteD1();
    expect(exec.mock.calls.length).toBeLessThan(5);
  });

  it('lets a test bring an older schema up from where it stopped', () => {
    sqliteD1({}, { before: '0049' });
    const { sql } = sqliteD1({}, { before: '0049' });
    const before = schemaOf(sql);
    applyMigration(sql, '0049');
    expect(schemaOf(sql)).not.toEqual(before);
    expect(schemaOf(sqliteD1({}, { before: '0049' }).sql)).toEqual(before);
  });
});
