// The room's outbox triggers (docs/specs/006-document/document-storage.md "What the room holds"): a write queues the
// rows its trigger selects for the outbox's drain, each (document_id, kind, key) once.

/** A trigger that queues every (document_id, kind, key) row `keys` selects, as a schema step declares it. */
export function outboxTrigger(name: string, on: string, keys: string): string {
  return `CREATE TRIGGER IF NOT EXISTS ${name} ${on}
BEGIN
  DELETE FROM outbox WHERE (document_id, kind, key) IN (${keys});
  INSERT INTO outbox (document_id, kind, key) ${keys};
END;`;
}

/**
 * How far the drain that runs, or ran last, has read (document-outbox.ts): a key up to this id may have been pushed
 * already, one after it certainly was not.
 */
export const OUTBOX_TAKEN = `CREATE TABLE IF NOT EXISTS outbox_taken (
  one   INTEGER PRIMARY KEY CHECK (one = 1),
  up_to INTEGER NOT NULL
);`;

const DECLARED =
  /^(CREATE TRIGGER )(?:IF NOT EXISTS )?([\s\S]*?)\nBEGIN\n {2}DELETE FROM outbox WHERE \(document_id, kind, key\) IN \(([\s\S]*)\);\n {2}INSERT INTO outbox \(document_id, kind, key\) [\s\S]*;\nEND$/;

type Exec = (query: string) => { toArray(): Record<string, unknown>[] };

/**
 * Gives every declared outbox trigger the body a room runs: a key already queued and not read by a drain is left as it
 * is. A write of five thousand cells queues its tab once, where the declared body queued it five thousand times, three
 * rows each (docs/specs/016-platform/written-rows.md "What one cell costs"). A key a drain has read gets a new id, so
 * it stays for the next one. Runs after every schema step; a trigger that has its body is left.
 */
export function settleOutboxTriggers(exec: Exec): number {
  const declared = exec(
    `SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND sql LIKE '%INSERT INTO outbox%'`,
  )
    .toArray()
    .flatMap(({ name, sql }) => {
      const match = DECLARED.exec(String(sql));
      return match ? [{ name: String(name), on: match[2]!, keys: match[3]! }] : [];
    });
  for (const { name, on, keys } of declared) {
    exec(`DROP TRIGGER ${name}`);
    exec(`CREATE TRIGGER ${on}
BEGIN
  DELETE FROM outbox
   WHERE id <= (SELECT up_to FROM outbox_taken) AND (document_id, kind, key) IN (${keys});
  INSERT INTO outbox (document_id, kind, key)
    ${keys}
    EXCEPT SELECT document_id, kind, key FROM outbox;
END`);
  }
  return declared.length;
}
