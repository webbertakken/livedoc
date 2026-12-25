// A text changeset reverted (docs/specs/024-agents/agent-changesets.md "A text document's changesets", Revert): its
// undo step undone as a new change by a client of its own, so what it wrote is deleted, what it deleted is written again
// where it stood, and what anyone wrote since stays. The threads it began are resolved, never deleted.
import * as Y from 'yjs';
import { LiveThreads } from '../live/live-threads';
import { TextDocumentState } from '../text-document-state';
import { deletionsOfUpdate, UndoSteps, VersionSnapshots } from '@livedoc/live-updates';
import { THREADS_MAP } from '../live/live-names';
import { AGENT_TEXT_ORIGIN } from './apply';

/** The update that reverts the changeset; null when it changes nothing, or the step does not read. */
export function revertTextChangeset(
  state: readonly Uint8Array[],
  encodedStep: Uint8Array,
  threads: readonly string[],
): Uint8Array | null {
  const step = UndoSteps.decode(encodedStep);
  if (!step) return null;
  const whole = TextDocumentState.merge(state);
  // What the step deleted is written again, so its content stays.
  const doc = TextDocumentState.loadStanding(
    [whole],
    VersionSnapshots.minus(deletionsOfUpdate(whole), step.deletions),
  );
  const updates: Uint8Array[] = [];
  doc.on('update', (update: Uint8Array) => updates.push(update));
  UndoSteps.undoUpdate(doc, step, [THREADS_MAP]);
  for (const id of threads) {
    const open = LiveThreads.read(doc).some((t) => t.id === id && !t.resolved);
    if (open) LiveThreads.resolve(doc, id, true, AGENT_TEXT_ORIGIN);
  }
  doc.destroy();
  return updates.length > 0 ? Y.mergeUpdates(updates) : null;
}
