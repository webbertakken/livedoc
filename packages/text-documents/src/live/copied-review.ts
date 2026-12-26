// What a copy of a text document keeps of its review (docs/specs/034-text-documents/files-and-print.md "Make a copy"):
// without Copy comments and suggestions, no thread and every pending suggestion rejected, as Google's copy reads; with
// it, resolved threads only with Include resolved. The threads are every live kind's (@livedoc/live-updates
// copied-threads.ts); the suggestions are a text document's own.
import { CopiedThreads, WHOLE_REVIEW, type CopiedReviewChoice } from '@livedoc/live-updates';
import { LiveSuggestions } from './live-suggestions';

export { WHOLE_REVIEW, type CopiedReviewChoice };

export const CopiedReview = {
  /** The state as a copy with these choices holds it, nothing deleted in it. */
  applied: (state: Uint8Array, choice: CopiedReviewChoice): Uint8Array =>
    CopiedThreads.applied(state, choice, (doc, chosen) => {
      if (!chosen.comments) LiveSuggestions.settleAll(doc, false, null);
    }),
} as const;
