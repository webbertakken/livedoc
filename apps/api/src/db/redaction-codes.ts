// redaction_code_sets (docs/specs/035-pdf-documents/redaction-and-protection.md "Redaction codes"): a person's named
// sets of codes, owner-scoped as custom stamps are, guests included; the shipped sets given to an owner once
// (redaction_code_owners), and deleted they stay deleted. A set's codes are kept whole, as JSON.
import {
  PDF_REDACTION_CODE_SETS_MAX,
  RedactionCodes,
  SHIPPED_REDACTION_CODE_SETS,
  SHIPPED_REDACTION_CODES,
  type RedactionCodeSetInput,
  type RedactionCodeSetPatch,
  type RedactionCodeSetRecord,
  type ShippedRedactionCodeSet,
} from '@livedoc/pdf-documents';
import type { Env } from '../types';

type Db = Pick<Env, 'DB'>;

type RedactionCodeSetRow = {
  id: string;
  owner_id: string;
  name: string;
  codes: string;
  shipped: string | null;
  created_at: number;
  updated_at: number;
};

/** A kept set and whose it is. */
export type OwnedRedactionCodeSet = {
  readonly ownerId: string;
  readonly set: RedactionCodeSetRecord;
};

const COLS = 'id, owner_id, name, codes, shipped, created_at, updated_at';

const isShipped = (v: unknown): v is ShippedRedactionCodeSet =>
  SHIPPED_REDACTION_CODE_SETS.includes(v as ShippedRedactionCodeSet);

function codesOf(row: RedactionCodeSetRow): RedactionCodeSetRecord['codes'] {
  try {
    const codes = RedactionCodes.kept(JSON.parse(row.codes));
    if (codes) return codes;
  } catch {
    // Said below: a set whose codes are not a set's reads as empty.
  }
  console.error(`[redaction-codes] codes-unreadable id=${row.id}`);
  return [];
}

const recordOf = (row: RedactionCodeSetRow): RedactionCodeSetRecord => ({
  id: row.id,
  name: row.name,
  codes: codesOf(row),
  ...(isShipped(row.shipped) ? { shipped: row.shipped } : {}),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/** The owner's sets, oldest first. */
export async function listRedactionCodeSets(
  env: Db,
  ownerId: string,
): Promise<RedactionCodeSetRecord[]> {
  const rows = await env.DB.prepare(
    `SELECT ${COLS} FROM redaction_code_sets WHERE owner_id = ? ORDER BY created_at, id`,
  )
    .bind(ownerId)
    .all<RedactionCodeSetRow>();
  return (rows.results ?? []).map(recordOf);
}

/** A set by its id, and whose it is; null where none is kept. */
export async function getRedactionCodeSet(
  env: Db,
  id: string,
): Promise<OwnedRedactionCodeSet | null> {
  const row = await env.DB.prepare(`SELECT ${COLS} FROM redaction_code_sets WHERE id = ?`)
    .bind(id)
    .first<RedactionCodeSetRow>();
  return row ? { ownerId: row.owner_id, set: recordOf(row) } : null;
}

/**
 * Gives the owner the shipped sets where they were never given them; how many were given. Two reads at once give
 * them once: the owner's row is taken first, and only the read that took it gives the sets.
 */
export async function giveShippedRedactionCodes(
  env: Db,
  ownerId: string,
  now: number,
  mint: () => string,
): Promise<number> {
  const taken = await env.DB.prepare(
    'INSERT OR IGNORE INTO redaction_code_owners (owner_id, shipped_at) VALUES (?, ?)',
  )
    .bind(ownerId, now)
    .run();
  if ((taken.meta.changes ?? 0) === 0) return 0;
  // Before `now`: a set made in the same instant lists after them.
  const since = now - SHIPPED_REDACTION_CODES.length;
  await env.DB.batch(
    SHIPPED_REDACTION_CODES.map(({ shipped, name, codes }, at) =>
      env.DB.prepare(`INSERT INTO redaction_code_sets (${COLS}) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(
        mint(),
        ownerId,
        name,
        JSON.stringify(codes),
        shipped,
        since + at,
        since + at,
      ),
    ),
  );
  return SHIPPED_REDACTION_CODES.length;
}

/**
 * Keeps a set for its owner, where they keep fewer than `PDF_REDACTION_CODE_SETS_MAX` at that instant; answers it,
 * or null where they keep the most already (two makes at once never pass the cap together).
 */
export async function createRedactionCodeSet(
  env: Db,
  ownerId: string,
  input: RedactionCodeSetInput,
  now: number,
): Promise<RedactionCodeSetRecord | null> {
  const made = await env.DB.prepare(
    `INSERT INTO redaction_code_sets (${COLS})
     SELECT ?1, ?2, ?3, ?4, NULL, ?5, ?5
      WHERE (SELECT COUNT(*) FROM redaction_code_sets WHERE owner_id = ?2) < ?6`,
  )
    .bind(
      input.id,
      ownerId,
      input.name,
      JSON.stringify(input.codes),
      now,
      PDF_REDACTION_CODE_SETS_MAX,
    )
    .run();
  if ((made.meta.changes ?? 0) === 0) return null;
  return { ...input, createdAt: now, updatedAt: now };
}

/** Renames a set or replaces its codes; it is then the person's own, no longer a shipped set as given. */
export async function updateRedactionCodeSet(
  env: Db,
  id: string,
  patch: RedactionCodeSetPatch,
  now: number,
): Promise<void> {
  await env.DB.prepare(
    `UPDATE redaction_code_sets
        SET name = COALESCE(?2, name), codes = COALESCE(?3, codes), shipped = NULL, updated_at = ?4
      WHERE id = ?1`,
  )
    .bind(id, patch.name ?? null, patch.codes ? JSON.stringify(patch.codes) : null, now)
    .run();
}

/** Deletes a set. */
export async function deleteRedactionCodeSet(env: Db, id: string): Promise<void> {
  await env.DB.prepare('DELETE FROM redaction_code_sets WHERE id = ?').bind(id).run();
}
