// What a copy of a live tab keeps of its comment threads (docs/specs/034-text-documents/files-and-print.md "Make a
// copy"; docs/specs/035-pdf-documents/live-editing-and-storage.md "Copies, the Trash and versions"): without Copy
// comments, no thread; with it, resolved threads only with Include resolved. Made from the stored state into a
// document of its own, collected, so what is left out is gone from the copy's bytes, never only hidden.
import * as Y from 'yjs';
import type { LiveThread } from './comment-threads';

/** The Copy document dialog's two review choices. */
export type CopiedReviewChoice = { readonly comments: boolean; readonly resolved: boolean };

/** The root every live kind keeps its threads in (comment-threads.ts). */
const THREADS = 'threads';

export const CopiedThreads = {
  /** Whether a choice keeps every thread: the state is then handed on as it is. */
  keepsAll: (choice: CopiedReviewChoice): boolean => choice.comments && choice.resolved,

  /**
   * The state as a copy with these choices holds it; the state itself when everything is kept. `settle` changes the
   * kind's own parts first (a text document's pending suggestions, rejected without Copy comments).
   */
  applied(
    state: Uint8Array,
    choice: CopiedReviewChoice,
    settle?: (doc: Y.Doc, choice: CopiedReviewChoice) => void,
  ): Uint8Array {
    if (CopiedThreads.keepsAll(choice)) return state;
    const doc = new Y.Doc({ gc: true });
    try {
      Y.applyUpdate(doc, state);
      settle?.(doc, choice);
      const threads = doc.getMap<LiveThread>(THREADS);
      doc.transact(() => {
        for (const [id, thread] of [...threads.entries()])
          if (!choice.comments || thread.get('resolved') === true) threads.delete(id);
      });
      // A fresh document from the collected one: nothing deleted above is in what is handed on.
      return Y.encodeStateAsUpdate(doc);
    } finally {
      doc.destroy();
    }
  },
} as const;
