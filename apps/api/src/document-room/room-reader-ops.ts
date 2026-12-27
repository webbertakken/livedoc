// What a socket receives of a room op when its reader is no Editor (docs/specs/006-document/kinds-outside-the-canvas.md
// "What a reader receives of the past"; docs/specs/034-text-documents/review.md "What a Viewer receives"): of a live
// tab's update what the room sequenced beside it for their level, never the update itself, and of one replayed its
// tab's `stale`, since words typed in one update and deleted in a later one would come along; to a Viewer no caret
// (review.md: Google's Viewing mode shows no cursors, and a caret beside a suggestion as it appears would say whose it
// is), no notice of an agent's change to a text document, which names its author beside what they said of it, and no
// spreadsheet thread; a tab's `stale` and every other op as they are.
import type { AccessLevel } from '@livedoc/api-schema';
import { liveTabKindOfFrame } from '../live-tabs/live-tab-kinds';

// A text document caret's op kind (room-messages.ts).
const TEXT_DOCUMENT_CARET = 'text-document-caret';

/** What each level below an Editor receives in place of a live tab's op; null for nothing. */
export type ForReaders = Readonly<Record<Exclude<AccessLevel, 'edit'>, unknown>>;

/** What readers receive in place of each sequenced op, by the op. */
export type ReaderOps = WeakMap<object, ForReaders>;

/** Replayed ops with each tab's `stale` told once, by its last: one reading of the state holds them all. */
export function lastStaleOnly<T extends { readonly op: unknown }>(ops: readonly T[]): T[] {
  const told = new Set<string>();
  return ops
    .toReversed()
    .filter(({ op }) => {
      const { kind, tabId, stale } = (op ?? {}) as Record<string, unknown>;
      if (stale !== true) return true;
      const tab = `${String(kind)}:${String(tabId)}`;
      if (told.has(tab)) return false;
      told.add(tab);
      return true;
    })
    .toReversed();
}

/**
 * The op as a reader of this level receives it, or null for none. A live tab's update is told as its tab's `stale`
 * when it is replayed, or when the room sequenced nothing beside it, so the reader reads the state for their level.
 */
export function readerOpOf(
  op: unknown,
  level: AccessLevel,
  { forReaders, replayed = false }: { forReaders: ReaderOps; replayed?: boolean },
): unknown {
  if (level === 'edit' || typeof op !== 'object' || op === null) return op;
  const frame = op as { kind?: unknown; tabId?: unknown; stale?: unknown };
  if (level === 'view') {
    if (frame.kind === TEXT_DOCUMENT_CARET) return null;
    // The change itself arrives as writing; who made it and what they said of it does not.
    if (frame.kind === 'text-changeset') return null;
    // A spreadsheet's comment thread never reaches a Viewer (docs/specs/029-sheets/review.md "Who may do what", D655).
    if (frame.kind === 'sheet-thread') return null;
  }
  if (!liveTabKindOfFrame(frame.kind) || frame.stale === true) return op;
  const told = replayed ? undefined : forReaders.get(op);
  if (told) return told[level];
  if (typeof frame.tabId !== 'string') return null;
  return { kind: frame.kind, tabId: frame.tabId, stale: true };
}
