import { describe, expect, it } from 'vitest';
import { TextDocumentState } from './text-document-state';
import { LiveThreads } from './live/live-threads';
import { textDocumentThreadsAlone } from './threads-alone';

// docs/specs/006-document/locked-tabs.md "What a lock leaves": a locked text document takes comments alone.

const base = TextDocumentState.fromBody([{ text: 'Agreed' }]);
const updateOf = (change: (doc: ReturnType<typeof TextDocumentState.load>) => void): Uint8Array => {
  const doc = TextDocumentState.load([base]);
  change(doc);
  return TextDocumentState.since(
    TextDocumentState.encode(doc),
    TextDocumentState.stateVectorOf(base),
  );
};

describe('textDocumentThreadsAlone', () => {
  it('is true of a comment and false of a word', () => {
    const comment = updateOf((doc) =>
      LiveThreads.begin(
        doc,
        {
          id: 'th',
          tab: 't.0',
          ...LiveThreads.anchorFor(TextDocumentState.body(doc), 0, 1),
          quote: '',
          comment: {
            id: 'c1',
            text: 'Agreed?',
            at: 1,
            author: { key: 'k-ada', name: 'Ada', colour: '#000' },
          },
        },
        'me',
      ),
    );
    expect(textDocumentThreadsAlone([base], comment)).toBe(true);
    const word = updateOf((doc) => TextDocumentState.replaceBody(doc, [{ text: 'Changed' }]));
    expect(textDocumentThreadsAlone([base], word)).toBe(false);
  });
});
