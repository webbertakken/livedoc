// docs/specs/034-text-documents/live-editing-and-storage.md "What the room loads".
import * as Y from 'yjs';
import { describe, expect, it } from 'vitest';
import { UndoSteps } from '@livedoc/live-updates';
import { applyTextChangeset } from './agent-edits/apply';
import { parseTextOps } from './agent-edits/parse';
import { revertTextChangeset } from './agent-edits/revert';
import { LiveThreads } from './live/live-threads';
import { TextDocumentState } from './text-document-state';
import { restoreUpdate } from './versions/version-restore';

const AUTHOR = { key: 'owner-1', name: 'Webber', colour: '#3366cc' };

const textOf = (doc: Y.Doc) => TextDocumentState.paragraphs(doc).map((p) => p.text);

const holds = (update: Uint8Array, words: string): boolean =>
  new TextDecoder().decode(update).includes(words);

/** The state after each body was written over the one before. */
function rewrittenState(...bodies: string[][]): Uint8Array {
  const doc = TextDocumentState.load();
  for (const body of bodies)
    TextDocumentState.replaceBody(
      doc,
      body.map((text) => ({ text })),
    );
  return TextDocumentState.encode(doc);
}

const STATE = rewrittenState(
  ['an early draft'],
  ['the second draft'],
  ['as it stands', 'and ends'],
);

function apply(state: Uint8Array, text: string) {
  const parsed = parseTextOps(text);
  if (!parsed.ok) throw new Error(parsed.message);
  const applied = applyTextChangeset({
    state: [state],
    format: 'odf',
    ops: parsed.ops,
    author: AUTHOR,
    now: 1_000,
    newId: () => 'id1',
    // What a view of the standing state answers, which a replace names.
    base: Y.encodeStateVectorFromUpdate(TextDocumentState.standing([state])),
  });
  if (!applied.ok) throw new Error(applied.message);
  return applied;
}

describe('TextDocumentState.standing', () => {
  it('holds what the document reads and none of the words deleted from it', () => {
    const standing = TextDocumentState.standing([STATE]);

    expect(textOf(TextDocumentState.load([standing]))).toEqual(['as it stands', 'and ends']);
    expect(holds(standing, 'draft')).toBe(false);
  });

  it('reads a state held in chunks and a log as one', () => {
    const doc = TextDocumentState.load([STATE]);
    const before = Y.encodeStateVector(doc);
    TextDocumentState.replaceBody(doc, [{ text: 'logged' }]);
    const logged = Y.encodeStateAsUpdate(doc, before);

    expect(textOf(TextDocumentState.loadStanding([STATE, logged]))).toEqual(['logged']);
  });

  it('reads no updates as an empty document', () => {
    expect(textOf(TextDocumentState.loadStanding([]))).toEqual(['']);
  });
});

describe('a changeset on a much rewritten state', () => {
  it('lands on the whole state', () => {
    const { update } = apply(STATE, 'edit "as it stands" "as it now stands"');

    expect(textOf(TextDocumentState.load([STATE, update!]))).toEqual([
      'as it now stands',
      'and ends',
    ]);
  });

  it('is reverted, its deleted words written again', () => {
    const { update, step } = apply(STATE, 'replace "another document"');
    const after = Y.mergeUpdates([STATE, update!]);

    const revert = revertTextChangeset([after], UndoSteps.encode(step), [])!;

    expect(textOf(TextDocumentState.load([after, revert]))).toEqual(['as it stands', 'and ends']);
  });
});

describe('a version of a much rewritten state', () => {
  it('is restored, what was deleted since it written again', () => {
    const version = Y.encodeSnapshot(Y.snapshot(TextDocumentState.load([STATE])));
    const doc = TextDocumentState.load([STATE]);
    TextDocumentState.replaceBody(doc, [{ text: 'written since' }]);
    const later = TextDocumentState.encode(doc);

    const restore = restoreUpdate([later], version)!;

    expect(textOf(TextDocumentState.load([later, restore]))).toEqual(['as it stands', 'and ends']);
  });
});

describe('a comment thread across a deleted paragraph', () => {
  it('keeps its start where the paragraph it ended in is gone', () => {
    const doc = TextDocumentState.load([rewrittenState(['starts here', 'ends here'])]);
    const [first, last] = TextDocumentState.body(doc).toArray() as Y.XmlElement[];
    const [from, to] = [first!.get(0) as Y.XmlText, last!.get(0) as Y.XmlText];
    LiveThreads.begin(
      doc,
      {
        id: 'th1',
        tab: 't.0',
        start: LiveThreads.anchorFor(from, 0, 6).start,
        end: LiveThreads.anchorFor(to, 0, 4).end,
        quote: 'starts here ends',
        comment: { id: 'c1', text: 'why', at: 1, author: AUTHOR },
      },
      'test',
    );
    TextDocumentState.body(doc).delete(1, 1);

    const standing = TextDocumentState.loadStanding([TextDocumentState.encode(doc)]);
    const anchor = LiveThreads.anchor(standing, LiveThreads.read(standing)[0]!);

    expect(anchor?.start.index).toBe(0);
    expect(anchor?.end).toEqual(anchor?.start);
    expect(anchor?.deleted).toBe(false);
  });
});
