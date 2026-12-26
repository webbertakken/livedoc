// What a live tab's versions hold outside its state (docs/specs/009-elements/images.md "What holds an image";
// docs/specs/006-document/blob-store.md "Holds and retention"): the gallery images a text document's version shows, the
// blobs a PDF document's version names. What a version shows never changes, so each is read once from the state that
// holds it, kept on its row, and gone with it. A row not read yet holds null.
import type { DocumentEnv } from '../types';
import { snapshotAt, versionRows, type VersionTables } from './version-rows';

/** How a kind reads what its versions hold. */
export type HoldingVersions = {
  readonly tag: string;
  readonly tables: Pick<VersionTables, 'versions'>;
  /** The state's updates of a term, which every version taken in it is a point in; null when none are kept. */
  readonly statesOf: (
    env: DocumentEnv,
    tabId: string,
    term: number,
  ) => Promise<readonly Uint8Array[] | null>;
  /** What the state holds at each version (encoded snapshots), in their order. */
  readonly holdsAt: (
    stored: readonly Uint8Array[],
    versions: readonly Uint8Array[],
  ) => readonly (readonly string[])[];
};

/** Reads what the tab's versions hold, where a row does not say yet. */
async function readHolds(env: DocumentEnv, kind: HoldingVersions, tabId: string): Promise<void> {
  const db = env.DOCUMENT_DB;
  const { versions } = kind.tables;
  const started = Date.now();
  const unread = new Set(
    (
      await db
        .prepare(`SELECT id FROM ${versions} WHERE tab_id = ? AND holds IS NULL`)
        .bind(tabId)
        .all<{ id: string }>()
    ).results.map((r) => r.id),
  );
  if (unread.size === 0) return;
  const rows = await versionRows(env, kind.tables, tabId);
  const asked = rows.flatMap((row, index) =>
    unread.has(row.id) ? [{ id: row.id, term: row.term, snapshot: snapshotAt(rows, index) }] : [],
  );
  for (const term of new Set(asked.map((version) => version.term))) {
    const inTerm = asked.filter((version) => version.term === term);
    const stored = await kind.statesOf(env, tabId, term);
    const holds = stored
      ? kind.holdsAt(
          stored,
          inTerm.map((version) => version.snapshot),
        )
      : inTerm.map(() => []);
    await db.batch(
      inTerm.map((version, i) =>
        db
          .prepare(`UPDATE ${versions} SET holds = ? WHERE tab_id = ? AND id = ?`)
          .bind(JSON.stringify(holds[i]), tabId, version.id),
      ),
    );
  }
  console.info(
    `${kind.tag} version-holds tab=${tabId} versions=${asked.length} ms=${Date.now() - started}`,
  );
}

/**
 * Whether every version of the tab says what it holds, once those that did not were read. False, logged, when one
 * could not be: then nothing the tab ever told may be taken back.
 */
export async function versionsTold(
  env: DocumentEnv,
  kind: HoldingVersions,
  tabId: string,
): Promise<boolean> {
  try {
    await readHolds(env, kind, tabId);
    return true;
  } catch (error) {
    console.error(`${kind.tag} version-holds-failed tab=${tabId}`, error);
    return false;
  }
}

/** What the tab's versions hold, each once. */
export async function versionHolds(
  env: DocumentEnv,
  tables: Pick<VersionTables, 'versions'>,
  tabId: string,
): Promise<string[]> {
  const { results } = await env.DOCUMENT_DB.prepare(
    `SELECT DISTINCT held.value AS held FROM ${tables.versions} v, json_each(v.holds) held WHERE v.tab_id = ?`,
  )
    .bind(tabId)
    .all<{ held: string }>();
  return results.map((r) => r.held);
}
