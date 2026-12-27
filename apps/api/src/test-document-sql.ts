import type { DatabaseSync, SQLInputValue, StatementSync } from 'node:sqlite';
import type { DocumentSql, DocumentSqlCursor } from './document-room/document-db';
import { assertD1Compound } from './test-d1-compound';

// `ctx.storage.sql` for node tests: SqlStorage's `exec` over a node:sqlite database, for a room's SQLite
// (docs/specs/006-document/document-storage.md). Like SqlStorage, a call without bindings may hold several
// statements (the schema); a call with bindings is one statement. Not a `.test.ts` file, so vitest doesn't collect
// it as a suite.

function toNode(value: unknown): SQLInputValue {
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return value as SQLInputValue;
}

// A statement that changes the tables themselves.
const CHANGES_TABLES = /^\s*(?:create|alter|drop)\b/i;

// More than one statement: a `;` with anything but whitespace after it.
function isScript(query: string): boolean {
  return query.trimEnd().replace(/;$/, '').includes(';');
}

const statements = new WeakMap<DatabaseSync, Map<string, StatementSync>>();

/** The statement compiled once for its database: compiling took most of a test's time in SQLite. */
export function compiled(db: DatabaseSync, query: string): StatementSync {
  const held = statements.get(db) ?? new Map<string, StatementSync>();
  statements.set(db, held);
  const statement = held.get(query) ?? db.prepare(query);
  held.set(query, statement);
  return statement;
}

/** After a script that may change the tables: a `SELECT *` compiled before it answers the columns of before. */
export const forgetCompiled = (db: DatabaseSync): void => void statements.delete(db);

// Every row this connection has written, triggers included.
export const totalChanges = (db: DatabaseSync): number =>
  Number((compiled(db, 'SELECT total_changes() AS n').get() as { n: number }).n);

export function nodeDocumentSql(db: DatabaseSync): DocumentSql & { readonly databaseSize: number } {
  const pragma = (name: string): number =>
    Number(Object.values(db.prepare(`PRAGMA ${name}`).get() ?? {})[0]);
  return {
    // As a room's own SQLite says it: the pages in use, without those that rows left behind.
    get databaseSize(): number {
      return (pragma('page_count') - pragma('freelist_count')) * pragma('page_size');
    },
    exec(query: string, ...bindings: unknown[]): DocumentSqlCursor {
      // A room's SQLite holds D1's query limits: a compound SELECT of more than five terms is refused.
      assertD1Compound(query);
      if (bindings.length === 0 && isScript(query)) {
        db.exec(query);
        forgetCompiled(db);
        return { toArray: () => [], columnNames: [], rowsWritten: 0 };
      }
      const statement = compiled(db, query);
      const columnNames = statement.columns().map((c) => c.name);
      const args = bindings.map(toNode);
      // The rows a statement and its triggers wrote; Cloudflare counts the index entries too, so its count is higher.
      const before = totalChanges(db);
      if (columnNames.length === 0) {
        statement.run(...args);
        if (CHANGES_TABLES.test(query)) forgetCompiled(db);
        return { toArray: () => [], columnNames, rowsWritten: totalChanges(db) - before };
      }
      const rows = statement.all(...args).map((row) => ({ ...row }));
      return { toArray: () => rows, columnNames, rowsWritten: totalChanges(db) - before };
    },
  };
}

// DurableObjectStorage.transactionSync over node:sqlite: a savepoint, so one may sit inside another.
export function nodeTransaction(db: DatabaseSync): <T>(fn: () => T) => T {
  let depth = 0;
  return <T>(fn: () => T): T => {
    const name = `room_tx_${depth++}`;
    db.exec(`SAVEPOINT ${name}`);
    try {
      const result = fn();
      db.exec(`RELEASE ${name}`);
      return result;
    } catch (err) {
      db.exec(`ROLLBACK TO ${name}`);
      db.exec(`RELEASE ${name}`);
      throw err;
    } finally {
      depth--;
    }
  };
}

/** D1 as the shared tabs' owner check reads it (document-room/tab-share-owners.ts): every document one owner's. */
export const ONE_OWNER_DB = {
  prepare: () => ({
    bind: (ids: string) => ({
      all: async () => ({
        results: (JSON.parse(ids) as string[]).map((id) => ({ id, owner_id: 'o', name: id })),
      }),
    }),
  }),
} as unknown as D1Database;
