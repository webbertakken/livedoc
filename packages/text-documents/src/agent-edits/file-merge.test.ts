import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { writeMarkdown } from '../exports/markdown';
import { readMarkdownImport } from '../imports/markdown';
import { readLiveDocument } from '../live/live-read';
import { LiveThreads } from '../live/live-threads';
import { ReportBuilder } from '../report';
import { TextDocumentState } from '../text-document-state';
import { UndoSteps } from '../versions/undo-step';
import { mergeFileText, type FileMergeInput } from './file-merge';
import { mergeNoteText } from './merge-notes';
import { revertTextChangeset } from './revert';

// docs/specs/027-repositories/native-files.md "A text document", both moved: the file's text merged into the tab by
// paragraph, then by character; a stretch both changed keeps LiveDoc's text, noted with the file's; the file's other
// changes listed, not applied.

const modelOf = (markdown: string) => readMarkdownImport(markdown, new ReportBuilder());
const stateOf = (markdown: string): Uint8Array[] => [
  TextDocumentState.fromDocument(modelOf(markdown)),
];
const markdownOf = (state: readonly Uint8Array[]) =>
  writeMarkdown(readLiveDocument(TextDocumentState.load(state), 'odf')).trim();

const AUTHOR = { key: 'k1', name: 'Ada', colour: '#123456' };

function merge(
  base: string | null,
  ours: string,
  file: string,
  more: Partial<FileMergeInput> = {},
) {
  let n = 0;
  const state = more.state ?? stateOf(ours);
  const result = mergeFileText({
    state,
    format: 'odf',
    base: base === null ? null : modelOf(base),
    file: modelOf(file),
    path: 'docs/Plan.fodt',
    author: AUTHOR,
    now: 1_000,
    newId: () => `id${++n}`,
    ...more,
  });
  const after = result.update ? [...state, result.update] : [...state];
  return { result, after, text: markdownOf(after) };
}

const notesOf = (state: readonly Uint8Array[]) =>
  LiveThreads.read(TextDocumentState.load(state)).map((t) => [t.quote, t.comments[0]!.text]);

describe('mergeFileText', () => {
  it('takes a paragraph only the file changed, keeping what only LiveDoc changed', () => {
    const { result, text } = merge(
      'One.\n\nTwo.\n\nThree.',
      'One, edited in LiveDoc.\n\nTwo.\n\nThree.',
      'One.\n\nTwo.\n\nThree, edited in the file.',
    );
    expect(text).toBe('One, edited in LiveDoc.\n\nTwo.\n\nThree, edited in the file.');
    expect(result.results).toEqual(['merged ¶3']);
    expect(result.conflicts).toEqual([]);
    expect(result.unapplied).toEqual([]);
  });

  it('keeps the formatting around a changed word', () => {
    const { text } = merge(
      'Hello **bold** world.\n\nEnd.',
      'Hello **bold** world.\n\nEnd, here.',
      'Hello **bold** planet.\n\nEnd.',
    );
    expect(text).toBe('Hello **bold** planet.\n\nEnd, here.');
  });

  it('adds a paragraph only the file holds, in its own style', () => {
    const { result, text } = merge(
      '# Title\n\nBody.',
      '# Title\n\nBody, edited.',
      '# Title\n\nA new paragraph.\n\nBody.',
    );
    expect(text).toBe('# Title\n\nA new paragraph.\n\nBody, edited.');
    expect(result.results).toEqual(['merged ¶2']);
  });

  it('removes a paragraph only the file removed', () => {
    const { result, text } = merge(
      'One.\n\nTwo.\n\nThree.',
      'One.\n\nTwo.\n\nThree, edited.',
      'One.\n\nThree.',
    );
    expect(text).toBe('One.\n\nThree, edited.');
    expect(result.results).toEqual(['removed 1 paragraph']);
  });

  it('takes the same change made on both sides once', () => {
    const { result, text } = merge('One.\n\nTwo.', 'One.\n\nTwo, both.', 'One.\n\nTwo, both.');
    expect(text).toBe('One.\n\nTwo, both.');
    expect(result.update).toBeNull();
    expect(result.results).toEqual(['nothing to merge']);
  });

  it('merges one paragraph both changed in different places, by character', () => {
    const { result, text } = merge(
      'The quick brown fox jumps.',
      'The quick red fox jumps.',
      'The quick brown fox leaps.',
    );
    expect(text).toBe('The quick red fox leaps.');
    expect(result.conflicts).toEqual([]);
  });

  it('keeps LiveDoc’s text where both changed one stretch, noting the file’s once', () => {
    const first = merge('Hello world.', 'Hello LiveDoc.', 'Hello file.');
    expect(first.text).toBe('Hello LiveDoc.');
    expect(first.result.conflicts).toEqual([{ paragraph: 1, kind: 'text' }]);
    expect(first.result.results).toEqual(['noted ¶1 id1']);
    expect(notesOf(first.after)).toEqual([
      ['Hello LiveDoc.', 'Not applied from docs/Plan.fodt: Hello file.'],
    ]);
    // A later sync merges again and notes nothing twice.
    const again = merge('Hello world.', '', 'Hello file.', { state: first.after });
    expect(again.result.conflicts).toEqual([{ paragraph: 1, kind: 'text' }]);
    expect(again.result.threads).toEqual([]);
    expect(notesOf(again.after)).toHaveLength(1);
  });

  it('keeps a paragraph LiveDoc changed and the file removed, noted removed', () => {
    const { text, result, after } = merge('One.\n\nTwo.', 'One.\n\nTwo, edited.', 'One.');
    expect(text).toBe('One.\n\nTwo, edited.');
    expect(result.conflicts).toEqual([{ paragraph: 2, kind: 'text' }]);
    expect(notesOf(after)).toEqual([['Two, edited.', 'Not applied from docs/Plan.fodt: removed']]);
  });

  it('notes every differing paragraph when there is no base', () => {
    const { text, result } = merge(null, 'One.\n\nTwo.', 'One.\n\nTwo, in the file.');
    expect(text).toBe('One.\n\nTwo.');
    expect(result.conflicts).toEqual([{ paragraph: 2, kind: 'text' }]);
  });

  it('lists the file’s other changes, applying none, its formatting merged', () => {
    const { text, result } = merge(
      'Plain words.\n\n| A |\n| --- |\n| 1 |\n\nEnd.',
      'Plain words.\n\n| A |\n| --- |\n| 1 |\n\nEnd.',
      'Plain **words**.\n\n| A |\n| --- |\n| 2 |\n\nEnd.',
    );
    expect(text).toBe('Plain **words**.\n\n| A |\n| --- |\n| 1 |\n\nEnd.');
    expect(result.unapplied).toEqual([{ kind: 'a table', paragraph: 2 }]);
  });

  it('is undone by its revert', () => {
    const { result, after } = merge('One.\n\nTwo.', 'One.\n\nTwo.', 'One, changed.\n\nTwo.');
    const revert = revertTextChangeset(after, UndoSteps.encode(result.step), result.threads)!;
    expect(markdownOf([...after, revert])).toBe('One.\n\nTwo.');
  });

  it('cuts a long note to a comment’s length', () => {
    const note = mergeNoteText('a.fodt', 'x'.repeat(5_000));
    expect(note.length).toBe(2000);
    expect(note.endsWith('…')).toBe(true);
  });

  it('notes a paragraph only the file added, without a base, on the paragraph before it', () => {
    const { text, result, after } = merge(null, 'One.\n\nTwo.', 'One.\n\nNew.\n\nTwo.');
    expect(text).toBe('One.\n\nTwo.');
    expect(result.conflicts).toEqual([{ paragraph: 1, kind: 'text' }]);
    expect(notesOf(after)).toEqual([['One.', 'Not applied from docs/Plan.fodt: New.']]);
  });

  it('notes a stretch of paragraphs both changed once, with the file’s paragraphs', () => {
    const { result, after } = merge(
      'A.\n\nB.\n\nC.',
      'A.\n\nB, here.\n\nC, here.',
      'A.\n\nB, there.',
    );
    expect(result.conflicts).toEqual([{ paragraph: 2, kind: 'text' }]);
    expect(notesOf(after)).toEqual([['B, here.', 'Not applied from docs/Plan.fodt: B, there.']]);
  });

  it('notes on an empty paragraph at its start', () => {
    const empty = TextDocumentState.fromDocument({
      ...modelOf('x'),
      body: [
        {
          type: 'paragraph',
          style:
            modelOf('x').body[0]!.type === 'paragraph'
              ? (modelOf('x').body[0] as { style: string }).style
              : '',
          props: {},
          inlines: [],
        },
      ],
    });
    const { result, after } = merge('Was.', '', 'Now.', { state: [empty] });
    expect(result.conflicts).toEqual([{ paragraph: 1, kind: 'text' }]);
    expect(notesOf(after)).toEqual([['', 'Not applied from docs/Plan.fodt: Now.']]);
  });

  it('merges characters outside the basic plane whole', () => {
    const { text } = merge('Hi 😀 there.', 'Hi 😀 there!', 'Ho 😀 there.');
    expect(text).toBe('Ho 😀 there!');
  });

  it('keeps a removed paragraph’s objects, its words gone', () => {
    const base = modelOf('One.\n\nTwo.');
    const two = base.body[1] as Extract<(typeof base.body)[number], { type: 'paragraph' }>;
    const held = {
      ...base,
      body: [
        base.body[0]!,
        {
          ...two,
          inlines: [
            ...two.inlines,
            { type: 'field' as const, field: 'page-number' as const, text: '1', props: {} },
          ],
        },
      ],
    };
    const { result } = merge(null, '', 'One.', {
      state: [TextDocumentState.fromDocument(held)],
      base: held,
    });
    expect(result.results).toEqual(['merged ¶2']);
    expect(result.unapplied).toEqual([{ kind: 'a field' }]);
  });

  it('reports a conflict without a note once the tab holds as many threads as it may', () => {
    const full = { ...modelOf('Hello world.') };
    const state = [TextDocumentState.fromDocument(full)];
    const doc = TextDocumentState.load(state);
    for (let i = 0; i < 2000; i++)
      LiveThreads.begin(
        doc,
        {
          id: `t${i}`,
          tab: 't.0',
          ...LiveThreads.anchorFor(doc.getXmlFragment('body'), 0, 0),
          quote: '',
          comment: { id: `c${i}`, text: 'x', at: 0, author: AUTHOR },
        },
        null,
      );
    const crowded = [Y.encodeStateAsUpdate(doc)];
    const { result } = merge('Hello world.', '', 'Hello file.', {
      state: crowded,
      file: modelOf('Hello file.'),
    });
    expect(result.conflicts).toEqual([]);
    expect(result.threads).toEqual([]);
  });
});
