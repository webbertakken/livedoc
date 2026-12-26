// What a text document's state holds of its past (docs/specs/006-document/kinds-outside-the-canvas.md "What a reader
// receives of the past"): beside what was deleted from its writing, what its file brought and nothing names any more.
import { LivePast } from '@livedoc/live-updates';
import { withoutUnnamedParts } from './unnamed-parts';

export const TextDocumentPast: typeof LivePast = {
  ...LivePast,
  cleared: (state, roots) => {
    const cleared = LivePast.cleared(state, roots);
    // With `roots` the reader sees the versions, which show what was named then.
    return roots ? cleared : withoutUnnamedParts(cleared);
  },
};
