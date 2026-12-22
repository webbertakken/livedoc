// header_footer_presets (docs/specs/035-pdf-documents/document-tools.md "Presets"): a person's named settings of a
// header and footer set, owner-scoped as custom stamps are, guests included. A preset's settings are kept whole, as
// JSON, and read back by the set's own parser.
import {
  HeaderFooterPresets,
  PDF_HEADER_PRESETS_MAX,
  type HeaderFooterPresetInput,
  type HeaderFooterPresetRecord,
} from '@livedoc/pdf-documents';
import type { Env } from '../types';

type Db = Pick<Env, 'DB'>;

type HeaderFooterPresetRow = {
  id: string;
  owner_id: string;
  name: string;
  settings: string;
  created_at: number;
};

const COLS = 'id, owner_id, name, settings, created_at';

/** A kept preset, or null where its settings are no set's, which is logged. */
function recordOf(row: HeaderFooterPresetRow): HeaderFooterPresetRecord | null {
  try {
    const settings = HeaderFooterPresets.kept(JSON.parse(row.settings));
    if (settings) return { id: row.id, name: row.name, settings, createdAt: row.created_at };
  } catch {
    // Said below: a preset whose settings are not a set's is left out.
  }
  console.error(`[header-footer-presets] settings-unreadable id=${row.id}`);
  return null;
}

/** The owner's presets, oldest first; one whose settings cannot be read left out. */
export async function listHeaderFooterPresets(
  env: Db,
  ownerId: string,
): Promise<HeaderFooterPresetRecord[]> {
  const { results } = await env.DB.prepare(
    `SELECT ${COLS} FROM header_footer_presets WHERE owner_id = ? ORDER BY created_at, id`,
  )
    .bind(ownerId)
    .all<HeaderFooterPresetRow>();
  return results.flatMap((row) => recordOf(row) ?? []);
}

/** A preset by its id, and whose it is; null where there is none. */
export async function getHeaderFooterPresetOwner(env: Db, id: string): Promise<string | null> {
  const row = await env.DB.prepare('SELECT owner_id FROM header_footer_presets WHERE id = ?')
    .bind(id)
    .first<{ owner_id: string }>();
  return row?.owner_id ?? null;
}

/**
 * Keeps a preset for its owner, where they keep fewer than `PDF_HEADER_PRESETS_MAX` at that instant; answers it, or
 * null where they keep the most already (two makes at once never pass the cap together).
 */
export async function createHeaderFooterPreset(
  env: Db,
  ownerId: string,
  input: HeaderFooterPresetInput,
  now: number,
): Promise<HeaderFooterPresetRecord | null> {
  const made = await env.DB.prepare(
    `INSERT INTO header_footer_presets (${COLS})
     SELECT ?1, ?2, ?3, ?4, ?5
      WHERE (SELECT COUNT(*) FROM header_footer_presets WHERE owner_id = ?2) < ?6`,
  )
    .bind(
      input.id,
      ownerId,
      input.name,
      JSON.stringify(input.settings),
      now,
      PDF_HEADER_PRESETS_MAX,
    )
    .run();
  if ((made.meta.changes ?? 0) === 0) return null;
  return { ...input, createdAt: now };
}

/** Deletes a preset. */
export async function deleteHeaderFooterPreset(env: Db, id: string): Promise<void> {
  await env.DB.prepare('DELETE FROM header_footer_presets WHERE id = ?').bind(id).run();
}
