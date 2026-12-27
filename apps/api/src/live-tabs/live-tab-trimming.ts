// A live tab too large once thinned lets its oldest automatic versions go, and the text only they showed
// (docs/specs/034-text-documents/live-editing-and-storage.md "Trimming"). One walk of the state sizes what each
// version holds there and one rewrite without them all says what that comes to, so how many must go is worked out, not
// tried one by one: a rewrite of a state near the size takes about a second. For a kind whose state is never replaced,
// so its versions keep one term.
import * as Y from 'yjs';
import {
  deletedShare,
  structsOf,
  VersionSnapshots,
  withoutDeletedContent,
  type DeleteSet,
  type Struct,
} from '@livedoc/live-updates';
import { thinnedRows, thinnedRowStatements } from '../live-versions/version-thinning-apply';
import { planThinning } from '../live-versions/version-thinning';
import type { VersionRow } from '../live-versions/version-rows';
import type { DocumentEnv } from '../types';
import { droppableDeletions } from './deleted-text';

/** The sizes a kind trims at. `rowBytes`: the row cap a version that takes another's deletions stays under. */
export type TrimLimits = {
  readonly fromBytes: number;
  readonly toBytes: number;
  readonly keepsBytes: number;
  readonly rowBytes: number;
};

/** What a compaction knows of a tab: what may be dropped is worked out from these. */
export type TrimSources = {
  /** The deletions the compaction before held. */
  readonly settled: DeleteSet;
  /** Oldest first. */
  readonly versions: readonly VersionRow[];
  /** What each open notification window held deleted as it began. */
  readonly windows: readonly DeleteSet[];
};

/** A state with what goes for it: `statements` write the versions as they stand after. */
export type Trimmed = { readonly state: Uint8Array; readonly statements: D1PreparedStatement[] };

const contentBytes = (content: Y.Item['content']): number => {
  const encoder = new Y.UpdateEncoderV1();
  content.write(encoder, 0);
  return encoder.toUint8Array().length;
};

/** The first index `found` holds at, `found` holding from there on; `length` for none. */
function firstIndex(length: number, found: (index: number) => boolean): number {
  let low = 0;
  let high = length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (found(middle)) high = middle;
    else low = middle + 1;
  }
  return low;
}

/**
 * The bytes dropping automatic versions would free: at `k`, those the k oldest of them alone still hold once the ones
 * before them are gone. A version shows an item from the first that had it written to the first that had it deleted.
 */
function freedByVersion(state: Uint8Array, { settled, versions, windows }: TrimSources): number[] {
  const written = versions.map((v) => Y.decodeStateVector(v.stateVector));
  let deleted = VersionSnapshots.union([]);
  const deletedAt = versions.map((v) => {
    deleted = VersionSnapshots.union([deleted, VersionSnapshots.decodeDeletions(v.deletions)]);
    return deleted;
  });
  // How many automatic versions there are up to each, the newest never among those that may go.
  const automaticUpTo: number[] = [];
  const stays: number[] = [];
  let automatic = 0;
  let staying = 0;
  versions.forEach((version, i) => {
    const goes = version.kind === 'automatic' && i < versions.length - 1;
    automaticUpTo.push(goes ? ++automatic : automatic);
    stays.push(goes ? staying : ++staying);
  });
  const freed = new Array<number>(automatic + 1).fill(0);
  const whole = (ds: DeleteSet, struct: Struct) => deletedShare(ds, struct) === 'whole';
  for (const { reader } = structsOf(state); reader.curr !== null; reader.next()) {
    const struct = reader.curr;
    if (!(struct instanceof Y.Item) || struct.content instanceof Y.ContentDeleted) continue;
    if (!whole(settled, struct) || !windows.every((before) => whole(before, struct))) continue;
    const { client, clock } = struct.id;
    const first = firstIndex(versions.length, (i) => (written[i]!.get(client) ?? 0) > clock);
    const gone = firstIndex(versions.length, (i) => whole(deletedAt[i]!, struct));
    // Shown by none, or by one that stays.
    if (first >= gone || stays[gone - 1]! > (first > 0 ? stays[first - 1]! : 0)) continue;
    freed[automaticUpTo[gone - 1]!]! += contentBytes(struct.content);
  }
  return freed;
}

/** How many of the oldest automatic versions go for a state of `bytes` to reach the size it is trimmed to. */
function versionsToTrim(freed: readonly number[], bytes: number, limits: TrimLimits): number {
  const held = freed.reduce((n, of) => n + of, 0);
  const excess = bytes - Math.max(limits.toBytes, bytes - held + limits.keepsBytes);
  let count = 0;
  for (let k = 1, sum = 0; k < freed.length && sum < excess; k += 1) {
    sum += freed[k]!;
    // One that frees nothing goes only on the way to one that does.
    if (freed[k]! > 0) count = k;
  }
  return count;
}

/** The state and versions with the `count` oldest automatic versions gone. */
function withoutOldest(
  state: Uint8Array,
  sources: TrimSources,
  count: number,
  rowBytes: number,
  log: { readonly tag: string; readonly where: string },
) {
  const { versions } = sources;
  const automatic = versions.filter((v) => v.kind === 'automatic').length;
  const after = thinnedRows(
    versions,
    planThinning(
      versions.map((v) => ({ ...v, ownBytes: v.bytes - v.deletions.byteLength })),
      // No age or byte cap: the count alone picks the oldest.
      0,
      { keepAllDays: Infinity, autoMax: automatic - count, maxBytes: Infinity },
    ),
    rowBytes,
    log,
  );
  return {
    after,
    state: withoutDeletedContent(state, droppableDeletions({ ...sources, versions: after.kept })),
  };
}

/** The thinned state, trimmed where it is still past the size; `where` names the tab in its log lines. */
export function trimmedState(
  env: DocumentEnv,
  { versions: table, tag }: { readonly versions: string; readonly tag: string },
  where: string,
  state: Uint8Array,
  sources: TrimSources,
  limits: TrimLimits,
): Trimmed {
  const whole = { state, statements: [] };
  if (state.byteLength <= limits.fromBytes) return whole;
  const { versions } = sources;
  const log = { tag, where };
  const without = (count: number) => withoutOldest(state, sources, count, limits.rowBytes, log);
  const sized = freedByVersion(state, sources);
  const total = sized.reduce((n, of) => n + of, 0);
  // The walk sizes content alone, and what stood in a deleted element frees its whole record: scaled to what letting
  // every one of them go frees.
  const scale =
    total > 0 ? (state.byteLength - without(sized.length - 1).state.byteLength) / total : 0;
  const count = versionsToTrim(
    sized.map((of) => of * scale),
    state.byteLength,
    limits,
  );
  if (count === 0) {
    console.warn(`${tag} trim-short ${where} bytes=${state.byteLength}`);
    return whole;
  }
  const { after, state: trimmed } = without(count);
  console.info(
    `${tag} trimmed ${where} versions=${after.dropped.length} from=${state.byteLength} to=${trimmed.byteLength}`,
  );
  if (trimmed.byteLength > limits.fromBytes)
    console.warn(`${tag} trim-short ${where} bytes=${trimmed.byteLength}`);
  return {
    state: trimmed,
    statements: thinnedRowStatements(env, { versions: table }, versions[0]!.tabId, after),
  };
}
