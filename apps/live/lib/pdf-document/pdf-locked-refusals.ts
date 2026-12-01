// A change refused for touching a locked mark (docs/specs/035-pdf-documents/marks.md "Changing a mark": Lock;
// "Errors"): every way a mark changes meets the live changes' refusal, and its surface says why once, whatever the way.
import { useEffect } from 'react';
import type * as Y from 'yjs';
import { debugLog } from '@/lib/debug-log';

/** "This mark is locked. Unlock it to change it." (marks.md "Errors"). */
export const MARK_LOCKED_COPY = 'This mark is locked. Unlock it to change it.';

const listening = new WeakMap<Y.Doc, Set<() => void>>();

export const PdfLockedRefusals = {
  /** Listen for a change to `doc`'s marks refused for a locked mark; answers how to stop. */
  on: (doc: Y.Doc, listener: () => void): (() => void) => {
    const set = listening.get(doc) ?? new Set();
    set.add(listener);
    listening.set(doc, set);
    return () => set.delete(listener);
  },
  /** A change to `doc`'s marks was refused for a locked mark. */
  refused: (doc: Y.Doc): void => {
    debugLog('[pdf] mark-change-refused reason=pdf_mark_locked');
    for (const listener of [...(listening.get(doc) ?? [])]) listener();
  },
} as const;

/** Says MARK_LOCKED_COPY by `onProblem` each time a change to `doc`'s marks is refused for a locked mark. */
export function usePdfLockedRefusals(
  doc: Y.Doc | null,
  onProblem: (problem: string) => void,
): void {
  useEffect(
    () => (doc ? PdfLockedRefusals.on(doc, () => onProblem(MARK_LOCKED_COPY)) : undefined),
    [doc, onProblem],
  );
}
