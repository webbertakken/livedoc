// What a copy of a text document keeps of its review (docs/specs/034-text-documents/files-and-print.md "Make a copy"):
// without Copy comments and suggestions, no thread, every pending suggestion rejected, as Google's copy reads, and no
// comment or name in what it keeps of a file; with it, resolved threads only with Include resolved. The threads are
// every live kind's (@livedoc/live-updates copied-threads.ts); the suggestions are a text document's own.
import { CopiedThreads, WHOLE_REVIEW, type CopiedReviewChoice } from '@livedoc/live-updates';
import { ViewerCopy } from '../viewer/viewer-copy';
import { LiveSuggestions } from './live-suggestions';
import { withoutUnnamedParts } from './unnamed-parts';

export { WHOLE_REVIEW, type CopiedReviewChoice };

export const CopiedReview = {
  /**
   * The state as a copy with these choices holds it, nothing deleted in it: a copy has no past to undo, so neither is
   * what nothing in the document names any more (review.md "What the document no longer names").
   */
  applied: (state: Uint8Array, choice: CopiedReviewChoice): Uint8Array => {
    if (choice.comments) return withoutUnnamedParts(CopiedThreads.applied(state, choice));
    const settled = CopiedThreads.applied(state, choice, (doc) => {
      LiveSuggestions.settleAll(doc, false, null);
    });
    // Written afresh, as a Viewer's copy is: formatting taken off a text leaves its old value, a name in it, behind.
    return ViewerCopy.redacted([settled]);
  },
} as const;
