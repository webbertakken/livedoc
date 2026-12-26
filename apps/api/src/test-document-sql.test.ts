import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import { compiled, forgetCompiled, nodeDocumentSql } from './test-document-sql';

// The test databases compile each statement once (docs/specs/003-system-architecture/testing.md "What the api's tests
// read and write").
describe('compiled', () => {
  const database = () => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE notes (id INTEGER)');
    return db;
  };

  it('compiles a statement once for each database', () => {
    const db = database();
    const prepare = vi.spyOn(db, 'prepare');
    compiled(db, 'INSERT INTO notes VALUES (?)').run(1);
    compiled(db, 'INSERT INTO notes VALUES (?)').run(2);
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(compiled(db, 'SELECT id FROM notes').all()).toHaveLength(2);
    expect(compiled(database(), 'SELECT id FROM notes').all()).toHaveLength(0);
  });

  it('compiles again once the tables may have changed', () => {
    const db = database();
    compiled(db, 'INSERT INTO notes VALUES (1)').run();
    expect(compiled(db, 'SELECT * FROM notes').all()).toEqual([{ id: 1 }]);
    db.exec("ALTER TABLE notes ADD COLUMN words TEXT DEFAULT 'none'");
    forgetCompiled(db);
    expect(compiled(db, 'SELECT * FROM notes').all()).toEqual([{ id: 1, words: 'none' }]);
  });

  it('reads a column that a room’s own script adds', () => {
    const db = database();
    const sql = nodeDocumentSql(db);
    sql.exec('INSERT INTO notes VALUES (?)', 1);
    expect(sql.exec('SELECT * FROM notes WHERE id = ?', 1).columnNames).toEqual(['id']);
    sql.exec('ALTER TABLE notes ADD COLUMN words TEXT; ALTER TABLE notes ADD COLUMN who TEXT;');
    expect(sql.exec('SELECT * FROM notes WHERE id = ?', 1).columnNames).toEqual([
      'id',
      'words',
      'who',
    ]);
  });
});
