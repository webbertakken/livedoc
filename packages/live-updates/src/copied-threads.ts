// What a copy of a live tab keeps of its comment threads (docs/specs/034-text-documents/files-and-print.md "Make a
// copy"; docs/specs/035-pdf-documents/live-editing-and-storage.md "Copies, the Trash and versions"): without Copy
// comments, no thread; with it, resolved threads only with Include resolved. Made from the stored state into a
// document of its own, collected, so what is left out, and what was deleted before, is gone from the copy's bytes,
// never only hidden: a copy has no version history, so it holds no past.
import * as Y from 'yjs';
import type { LiveThread } from './comment-threads';
import { withoutDeletedContent } from './without-deleted-content';

/** The Copy document dialog's two review choices. */
export type CopiedReviewChoice = { readonly comments: boolean; readonly resolved: boolean };

/** What a copy made without the dialog keeps of its review: every thread. */
export const WHOLE_REVIEW: CopiedReviewChoice = { comments: true, resolved: true };

/** The root every live kind keeps its threads in (comment-threads.ts). */
const THREADS = 'threads';

export const CopiedThreads = {
  /**
   * The state as a copy with these choices holds it, nothing deleted in it. `settle` changes the kind's own parts
   * first (a text document's pending suggestions, rejected without Copy comments).
   */
  applied(
    state: Uint8Array,
    choice: CopiedReviewChoice,
    settle?: (doc: Y.Doc, choice: CopiedReviewChoice) => void,
  ): Uint8Array {
    const doc = new Y.Doc({ gc: true });
    try {
      Y.applyUpdate(doc, withoutDeletedContent(state));
      settle?.(doc, choice);
      const threads = doc.getMap<LiveThread>(THREADS);
      doc.transact(() => {
        for (const [id, thread] of [...threads.entries()])
          if (!choice.comments || (!choice.resolved && thread.get('resolved') === true))
            threads.delete(id);
      });
      return Y.encodeStateAsUpdate(doc);
    } finally {
      doc.destroy();
    }
  },
} as const;
