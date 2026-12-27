// A live tab's state thinned as it is compacted (docs/specs/034-text-documents/live-editing-and-storage.md "Thinning"),
// for a kind that asks for it, and trimmed of old versions where it is still too large (live-tab-trimming.ts). A failure
// keeps the state whole, logged.
import { deletionsOfUpdate, VersionSnapshots, withoutDeletedContent } from '@livedoc/live-updates';
import { fromBlob } from '../db/blob';
import { versionRows } from '../live-versions/version-rows';
import type { DocumentEnv } from '../types';
import { droppableDeletions } from './deleted-text';
import type { LiveTabKind } from './live-tab-kind';
import { trimmedState, type Trimmed } from './live-tab-trimming';

export async function thinnedState(
  env: DocumentEnv,
  kind: LiveTabKind,
  tabId: string,
  state: Uint8Array,
): Promise<Trimmed> {
  const whole = { state, statements: [] };
  const { thinning } = kind;
  if (!thinning || state.byteLength < thinning.fromBytes) return whole;
  try {
    const [chunks, versions, windows] = await Promise.all([
      env.DOCUMENT_DB.prepare(
        `SELECT bytes FROM ${kind.tables.chunks} WHERE tab_id = ? ORDER BY idx`,
      )
        .bind(tabId)
        .all<{ bytes: unknown }>(),
      versionRows(env, { versions: thinning.versions }, tabId),
      env.DOCUMENT_DB.prepare(`SELECT deletions FROM ${thinning.windows} WHERE tab_id = ?`)
        .bind(tabId)
        .all<{ deletions: unknown }>(),
    ]);
    const settled = (chunks.results ?? []).map((row) => fromBlob(row.bytes));
    // Never compacted yet: nothing has stood a cycle.
    if (settled.length === 0) return whole;
    const chunked = new Uint8Array(await new Blob(settled).arrayBuffer());
    const sources = {
      settled: deletionsOfUpdate(chunked),
      versions,
      windows: (windows.results ?? []).map((row) =>
        VersionSnapshots.decodeDeletions(fromBlob(row.deletions)),
      ),
    };
    const thinned = withoutDeletedContent(state, droppableDeletions(sources));
    console.info(
      `${kind.tag} thinned tab=${tabId} from=${state.byteLength} to=${thinned.byteLength}`,
    );
    if (!thinning.trim) return { state: thinned, statements: [] };
    return trimmedState(
      env,
      { versions: thinning.versions, tag: kind.tag },
      `tab=${tabId}`,
      thinned,
      sources,
      thinning.trim,
    );
  } catch (error) {
    console.warn(`${kind.tag} thin-failed tab=${tabId} error=${String(error)}`);
    return whole;
  }
}
