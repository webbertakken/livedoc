// What a reader of a live tab receives of its past (docs/specs/006-document/kinds-outside-the-canvas.md "What a reader
// receives of the past"): the state keeps every deleted word, for the versions are drawn from it. An Editor receives it
// whole; everybody else receives only what they may see in the versions, by what the kind declares (`versions`). Every way
// out of a live tab goes through here: the state a page reads, an update the room relays, the state a copy starts from.
import { levelAtLeast, type AccessLevel } from '@livedoc/api-schema';
import { base64OfBytes } from '@livedoc/office-packages';
import type { DocumentEnv } from '../types';
import type { LiveTabKind } from './live-tab-kind';
import type { LiveTabOp } from './room-live-tabs';
import { liveTabRevision } from './live-tab-revision';
import { readLiveTabStateAt } from './live-tab-store';

// The bytes of cleared states a room keeps while their tabs do not change. A cleared state holds what a document reads
// as, 0.5 MB for one rewritten to 12.5 MB; under a sixteenth of a Worker's 128 MB. Safe range: 2 to 16 MB.
export const CLEARED_STATES_MAX_BYTES = 8 * 1024 * 1024;

type ClearedState = { readonly rev: number; readonly state: Uint8Array };

/** Each room's cleared states, by its database: the one asked for longest ago first. */
const clearedStates = new WeakMap<object, Map<string, ClearedState>>();

/** Whether this level sees the kind's versions, so that it may hold what they are drawn from. */
export const seesPast = (kind: LiveTabKind, level: AccessLevel): boolean =>
  levelAtLeast(level, kind.versions.seenFrom);

/** A state as a reader of this level receives it. */
export function stateForLevel(
  kind: LiveTabKind,
  state: Uint8Array,
  level: AccessLevel,
): Uint8Array {
  if (level === 'edit') return state;
  return seesPast(kind, level)
    ? kind.state.past.cleared(state, kind.versions.editorsAlone)
    : kind.state.past.cleared(state);
}

/**
 * A version's own state, kept from before a replacement, as a reader of this level receives it: the roots no version
 * shows are left out whole, since what stood in them then may be deleted by now.
 */
export const versionStateForLevel = (
  kind: LiveTabKind,
  state: Uint8Array,
  level: AccessLevel,
): Uint8Array =>
  level === 'edit' || !kind.versions.editorsAlone
    ? state
    : kind.state.past.withoutRoots(state, kind.versions.editorsAlone);

/**
 * A relayed frame as everybody but an Editor receives it: without what the update deletes of its own
 * writing (typed and taken back offline). Where the update alone cannot tell, the tab's `stale`, so the reader reads
 * the state for their level.
 */
export function frameForReaders(
  kind: LiveTabKind,
  frame: LiveTabOp,
  update: Uint8Array,
): LiveTabOp {
  if ('stale' in frame) return frame;
  const cleared = kind.state.past.clearedUpdate(update);
  if (cleared === update) return frame;
  return cleared
    ? { ...frame, update: base64OfBytes(cleared) }
    : { kind: frame.kind, tabId: frame.tabId, stale: true };
}

/** The state a copy starts from, whoever makes it: a copy has no versions yet, so it holds no past. */
export const startingState = (kind: LiveTabKind, state: Uint8Array): Uint8Array =>
  kind.state.past.cleared(state);

/** A tab's state as a reader of this level receives it, with the revision it holds. */
export async function readLiveTabFor(
  env: DocumentEnv,
  kind: LiveTabKind,
  tabId: string,
  level: AccessLevel,
): Promise<{ state: Uint8Array; rev: number }> {
  if (level === 'edit') return readLiveTabStateAt(env, kind, tabId);
  const kept = clearedStates.get(env.DOCUMENT_DB) ?? new Map<string, ClearedState>();
  clearedStates.set(env.DOCUMENT_DB, kept);
  const key = `${tabId}:${seesPast(kind, level) ? 'versions' : 'none'}`;
  const known = kept.get(key);
  if (known && known.rev === (await liveTabRevision(env, kind, tabId))) {
    kept.delete(key);
    kept.set(key, known);
    return known;
  }
  const started = Date.now();
  const read = await readLiveTabStateAt(env, kind, tabId);
  const cleared = { rev: read.rev, state: stateForLevel(kind, read.state, level) };
  keep(kept, key, cleared);
  console.info(
    `${kind.tag} past-cleared tab=${tabId} level=${level} from=${read.state.byteLength} bytes=${cleared.state.byteLength} ms=${Date.now() - started}`,
  );
  return cleared;
}

function keep(kept: Map<string, ClearedState>, key: string, cleared: ClearedState): void {
  kept.delete(key);
  if (cleared.state.byteLength > CLEARED_STATES_MAX_BYTES) return;
  kept.set(key, cleared);
  let bytes = [...kept.values()].reduce((sum, { state }) => sum + state.byteLength, 0);
  for (const [oldest, { state }] of kept) {
    if (bytes <= CLEARED_STATES_MAX_BYTES) return;
    kept.delete(oldest);
    bytes -= state.byteLength;
  }
}
