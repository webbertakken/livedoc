// What a document's room tells D1, counted by the unit (docs/specs/016-platform/kept-bytes.md "What a room tells"): one
// size for each tab's words, each tab's comments, the cards, the images and each tab's files. A unit is many rows, and
// its size is one, so counting costs one row however much the unit holds.
//
// A unit asked for and refused leaves D1 as it was: what a room tells is derived, the document itself is safe in its
// room, and the drain goes on.
import { ROW_OVERHEAD_BYTES } from './kept-tables';
import type { Env } from '../types';

type Db = Pick<Env, 'DB'>;

export type KeptUnit = {
  readonly documentId: string;
  readonly unit: string;
  readonly bytes: number;
};

const encoder = new TextEncoder();
const utf8 = (text: string): number => encoder.encode(text).length;

/** What rows cost in D1: their text, and what every row costs beside it. */
export const rowsBytes = (rows: readonly unknown[]): number =>
  rows.reduce<number>((sum, row) => sum + ROW_OVERHEAD_BYTES + utf8(JSON.stringify(row)), 0);

// The words themselves, folded, and the index of their trigrams: measured, five times the words.
const SEARCH_COPIES = 5;

/** What a tab's words cost in the search index. */
export const searchBytes = (tabName: string, text: string): number =>
  ROW_OVERHEAD_BYTES + utf8(tabName) + SEARCH_COPIES * utf8(text);

const upsert = `INSERT INTO kept_units (document_id, unit, bytes)`;
const ONLY_CHANGED = `ON CONFLICT (document_id, unit) DO UPDATE SET bytes = excluded.bytes
     WHERE kept_units.bytes <> excluded.bytes`;

const forget = (env: Db, { documentId, unit }: KeptUnit): D1PreparedStatement =>
  env.DB.prepare('DELETE FROM kept_units WHERE document_id = ?1 AND unit = ?2').bind(
    documentId,
    unit,
  );

/** Counts a unit that is written whatever it costs: letting go of it would lose something. */
export function tellUnit(env: Db, unit: KeptUnit): D1PreparedStatement {
  if (unit.bytes === 0) return forget(env, unit);
  return env.DB.prepare(
    `${upsert}
     SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM documents WHERE id = ?1)
     ${ONLY_CHANGED}`,
  ).bind(unit.documentId, unit.unit, unit.bytes);
}

/**
 * Asks room for a unit, first in its batch: counted when it fits the document's owner. The unit's own statements then
 * carry `UNIT_ADMITTED`, so they run only if it was.
 */
export function askUnit(env: Db, unit: KeptUnit): D1PreparedStatement {
  if (unit.bytes === 0) return forget(env, unit);
  return env.DB.prepare(
    `${upsert}
     SELECT ?1, ?2, ?3
       FROM (SELECT ?3 - COALESCE((SELECT bytes FROM kept_units WHERE document_id = ?1 AND unit = ?2), 0) AS more) w
       JOIN documents d ON d.id = ?1
       JOIN kept_room r ON r.owner_id = d.owner_id AND r.store = 'database'
      WHERE w.more <= 0 OR w.more <= r.large_left
         OR (w.more <= r.small_bytes AND w.more <= r.small_left)
     ${ONLY_CHANGED}`,
  ).bind(unit.documentId, unit.unit, unit.bytes);
}

/** Whether a unit was admitted, as SQL: the document is `?1`, and the unit's name and size are bound where told. */
export const unitAdmitted = (unitParam: string, bytesParam: string): string =>
  `(${bytesParam} = 0 OR EXISTS (SELECT 1 FROM kept_units
     WHERE document_id = ?1 AND unit = ${unitParam} AND bytes = ${bytesParam}))`;

/** Statements for D1, and the units among them that may be refused. */
export type Telling = {
  readonly statements: readonly D1PreparedStatement[];
  readonly asked: readonly KeptUnit[];
};

export const telling = (
  statements: readonly D1PreparedStatement[],
  asked: readonly KeptUnit[] = [],
): Telling => ({ statements, asked });

export const allTold = (tellings: readonly Telling[]): Telling => ({
  statements: tellings.flatMap((t) => t.statements),
  asked: tellings.flatMap((t) => t.asked),
});

/** Runs a telling as one batch and answers the units that did not fit. */
export async function tell(env: Db, { statements, asked }: Telling): Promise<KeptUnit[]> {
  if (statements.length === 0) return [];
  const wanted = asked.filter((unit) => unit.bytes > 0);
  if (wanted.length === 0) {
    await env.DB.batch([...statements]);
    return [];
  }
  // A document that has gone, or has no row yet, takes nothing and refuses nothing.
  const refused = env.DB.prepare(
    `SELECT w.value ->> 'unit' AS unit
       FROM json_each(?1) w JOIN documents d ON d.id = w.value ->> 'documentId'
      WHERE NOT EXISTS (SELECT 1 FROM kept_units k
                         WHERE k.document_id = d.id AND k.unit = w.value ->> 'unit'
                           AND k.bytes = w.value ->> 'bytes')`,
  ).bind(JSON.stringify(wanted));
  const results = await env.DB.batch<{ unit: string }>([...statements, refused]);
  const unfit = new Set(results.at(-1)!.results.map((row) => row.unit));
  return wanted.filter((unit) => unfit.has(unit.unit));
}
