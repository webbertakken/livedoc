import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { readMarkdownImport } from '../imports/markdown';
import { readLiveDocument } from '../live/live-read';
import { tabFragment } from '../live/live-root';
import { paragraphElementsOf } from '../live/live-tables';
import { addLiveTab, liveTabList } from '../live/live-tabs';
import {
  LiveThreads,
  TEXT_DOCUMENT_THREAD_COMMENTS_MAX,
  type TextDocumentCommentAuthor,
} from '../live/live-threads';
import type { Block } from '../model/blocks';
import type { Picture } from '../model/pictures';
import type { TextDocument } from '../model/text-document';
import { ReportBuilder } from '../report';
import { TextDocumentState } from '../text-document-state';
import { UndoSteps } from '../versions/undo-step';
import { positionAt } from './comment-places';
import { mergeFileText } from './file-merge';
import { MERGE_COMMENT_QUOTE_MAX } from './merge-comments';
import { paragraphText } from './merge-side';
import { revertTextChangeset } from './revert';

// docs/specs/027-repositories/native-files.md "A text document", both moved, Comments: threads merge thread by
// thread, a thread the same on each side by its first comment's author and words; one the file added is anchored at
// the same characters of LiveDoc's paired paragraph; replies and resolved merge; one the file removed goes unless
// LiveDoc changed it.

type Said = { readonly by: string; readonly text: string };
type ThreadSpec = {
  /** Paragraph (1-based; 'other': a second document tab's only one, reading OTHER), and the words it covers. */
  readonly on: [number | 'other', string];
  readonly comments: readonly Said[];
  readonly resolved?: boolean;
};

const ADA = { key: 'k1', name: 'Ada', colour: '#123456' };
const author = (name: string): TextDocumentCommentAuthor =>
  name === 'Ada' ? ADA : { name, colour: '#6b7280', fromFile: true };

let ids = 0;

/** A live state of the markdown with the threads begun on it. */
function docOf(markdown: string, threads: readonly ThreadSpec[] = [], framed = false): Y.Doc {
  const model = readMarkdownImport(markdown, new ReportBuilder());
  const doc = TextDocumentState.load([
    TextDocumentState.fromDocument(framed ? framedByPictures(model) : model),
  ]);
  const firstTab = liveTabList(doc)[0]!.id;
  const paragraphs = paragraphElementsOf(tabFragment(doc, firstTab));
  if (threads.some((t) => t.on[0] === 'other')) {
    addLiveTab(doc, { id: 'other', name: 'Other', style: '' });
    const paragraph = tabFragment(doc, 'other').get(0) as Y.XmlElement;
    paragraph.removeAttribute('style');
    paragraph.insert(0, [new Y.XmlText(OTHER)]);
  }
  threads.forEach((t, k) => {
    const tab = t.on[0] === 'other' ? 'other' : firstTab;
    const paragraph =
      t.on[0] === 'other'
        ? (tabFragment(doc, 'other').get(0) as Y.XmlElement)
        : paragraphs[t.on[0] - 1]!;
    const from = paragraphText(paragraph).indexOf(t.on[1]);
    if (from < 0) throw new Error(`no "${t.on[1]}"`);
    const [start, end] = [
      positionAt(paragraph, from),
      positionAt(paragraph, from + t.on[1].length),
    ];
    const [first, ...replies] = t.comments;
    const id = `t${++ids}`;
    LiveThreads.begin(
      doc,
      {
        id,
        tab,
        start: Y.encodeRelativePosition(
          Y.createRelativePositionFromTypeIndex(start.type, start.index, 0),
        ),
        end: Y.encodeRelativePosition(
          Y.createRelativePositionFromTypeIndex(end.type, end.index, -1),
        ),
        quote: t.on[1],
        comment: {
          id: `c${ids}`,
          text: first!.text,
          at: 1000 * (k + 1),
          author: author(first!.by),
        },
      },
      null,
    );
    replies.forEach((r, i) =>
      LiveThreads.reply(
        doc,
        id,
        { id: `c${ids}.${i}`, text: r.text, at: 1000 * (k + 1) + i + 1, author: author(r.by) },
        null,
      ),
    );
    if (t.resolved) LiveThreads.resolve(doc, id, true, null);
  });
  return doc;
}

const modelOf = (
  markdown: string,
  threads: readonly ThreadSpec[] = [],
  framed = false,
): TextDocument => readLiveDocument(docOf(markdown, threads, framed), 'odf');

/** The model with its first paragraph between two pictures. */
function framedByPictures(model: TextDocument): TextDocument {
  const picture: Picture = { type: 'picture', media: 'm1', width: 10, height: 10, props: {} };
  return {
    ...model,
    media: { m1: { mediaType: 'image/png', bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) } },
    body: model.body.map((b: Block, i): Block =>
      i === 0 && b.type === 'paragraph' ? { ...b, inlines: [picture, ...b.inlines, picture] } : b,
    ),
  };
}

function merge(
  base: [string, ThreadSpec[], boolean?] | null,
  ours: [string, ThreadSpec[], boolean?],
  file: [string, ThreadSpec[], boolean?],
) {
  let n = 0;
  const state = [Y.encodeStateAsUpdate(docOf(...ours))];
  const result = mergeFileText({
    state,
    format: 'odf',
    base: base && modelOf(...base),
    file: modelOf(...file),
    path: 'docs/Plan.fodt',
    author: ADA,
    now: 50_000,
    newId: () => `id${++n}`,
  });
  const after = result.update ? [...state, result.update] : [...state];
  return { result, after };
}

/** Each thread as it stands: its paragraph, the words it covers, its comments and whether it is resolved. */
function threadsOf(state: readonly Uint8Array[]) {
  const doc = TextDocumentState.load(state);
  const tab = liveTabList(doc)[0]!.id;
  const paragraphs = paragraphElementsOf(tabFragment(doc, tab));
  return LiveThreads.read(doc)
    .filter((thread) => thread.tab === tab)
    .map((thread) => {
      const anchor = LiveThreads.anchor(doc, thread)!;
      let type: Y.AbstractType<unknown> | null = anchor.start.type;
      while (type && !paragraphs.includes(type as Y.XmlElement))
        type = type.parent as Y.AbstractType<unknown> | null;
      const paragraph = type as Y.XmlElement;
      const text = paragraphText(paragraph);
      const offset = (position: Y.AbsolutePosition) => {
        const children = paragraph.toArray();
        const before = (n: number) =>
          children.slice(0, n).reduce((at, c) => at + (c instanceof Y.XmlText ? c.length : 1), 0);
        // Between children (the paragraph itself), or inside one of its runs.
        return position.type === paragraph
          ? before(position.index)
          : before(children.indexOf(position.type as Y.XmlText)) + position.index;
      };
      return {
        on: [
          paragraphs.indexOf(paragraph) + 1,
          text.slice(offset(anchor.start), offset(anchor.end)),
        ] as [number, string],
        comments: thread.comments.map((c) => `${c.author.name}: ${c.text}`),
        resolved: thread.resolved,
      };
    });
}

const OTHER = 'Words in another tab.';
const DOC = 'One two three.\n\nFour five six.\n\nSeven eight.';

describe('mergeFileText comments', () => {
  it('adds a thread the file added at the same words of a paragraph LiveDoc edited', () => {
    const { result, after } = merge(
      [DOC, []],
      ['One two three, edited in LiveDoc.\n\nFour five six.\n\nSeven eight.', []],
      [DOC, [{ on: [1, 'two'], comments: [{ by: 'Bo', text: 'Why two?' }] }]],
    );
    expect(threadsOf(after)).toEqual([
      { on: [1, 'two'], comments: ['Bo: Why two?'], resolved: false },
    ]);
    expect(result.results).toContain('commented ¶1 id1');
    expect(result.threads).toEqual(['id1']);
    expect(result.unapplied).toEqual([]);
  });

  it('adds a thread on a paragraph the file added, with its replies and resolved', () => {
    const { after } = merge(
      [DOC, []],
      [DOC, []],
      [
        'One two three.\n\nA new paragraph here.\n\nFour five six.\n\nSeven eight.',
        [
          {
            on: [2, 'new'],
            comments: [
              { by: 'Bo', text: 'New?' },
              { by: 'Cy', text: 'Yes.' },
            ],
            resolved: true,
          },
        ],
      ],
    );
    expect(threadsOf(after)).toEqual([
      { on: [2, 'new'], comments: ['Bo: New?', 'Cy: Yes.'], resolved: true },
    ]);
  });

  it('lists a thread the file added in a paragraph LiveDoc removed', () => {
    const { result, after } = merge(
      [DOC, []],
      ['One two three.\n\nSeven eight.', []],
      [DOC, [{ on: [2, 'five'], comments: [{ by: 'Bo', text: 'Five?' }] }]],
    );
    expect(threadsOf(after)).toEqual([]);
    expect(result.unapplied).toEqual([{ kind: 'a comment', paragraph: 2 }]);
  });

  it('takes a reply the file added and one it removed, keeping LiveDoc’s own', () => {
    const base: ThreadSpec = {
      on: [1, 'two'],
      comments: [
        { by: 'Ada', text: 'Two?' },
        { by: 'Bo', text: 'Old reply.' },
      ],
    };
    const { result, after } = merge(
      [DOC, [base]],
      [DOC, [{ ...base, comments: [...base.comments, { by: 'Ada', text: 'Mine.' }] }]],
      [DOC, [{ ...base, comments: [base.comments[0]!, { by: 'Cy', text: 'From the file.' }] }]],
    );
    expect(threadsOf(after)[0]!.comments).toEqual([
      'Ada: Two?',
      'Ada: Mine.',
      'Cy: From the file.',
    ]);
    expect(result.results).toEqual(
      expect.arrayContaining([expect.stringMatching(/^replied ¶1 t\d+$/), 'removed 1 reply']),
    );
    expect(result.repliesRemoved).toEqual([{ author: 'Bo', words: 'Old reply.' }]);
  });

  it('keeps every reply of a thread whose replies the file all removed, noted as stripping', () => {
    const base: ThreadSpec = {
      on: [1, 'two'],
      comments: [
        { by: 'Ada', text: 'Two?' },
        { by: 'Bo', text: 'Yes.' },
        { by: 'Cy', text: 'Agreed, two it is, for all the reasons we discussed.' },
      ],
    };
    const { result, after } = merge(
      [DOC, [base]],
      [DOC, [base]],
      [DOC, [{ ...base, comments: [base.comments[0]!] }]],
    );
    expect(threadsOf(after).map((t) => t.comments)).toEqual([
      ['Ada: Two?', 'Bo: Yes.', 'Cy: Agreed, two it is, for all the reasons we discussed.'],
      ['Ada: Not applied from docs/Plan.fodt: removed every reply of the comment "Two?"'],
    ]);
    expect(result.repliesRemoved).toEqual([]);
    expect(result.conflicts).toEqual([{ paragraph: 1, kind: 'comment' }]);
  });

  it('takes resolved when only the file changed it', () => {
    const thread: ThreadSpec = { on: [2, 'five'], comments: [{ by: 'Ada', text: 'Five?' }] };
    const { after } = merge(
      [DOC, [thread]],
      [DOC, [thread]],
      [DOC, [{ ...thread, resolved: true }]],
    );
    expect(threadsOf(after)[0]!.resolved).toBe(true);
  });

  it('resolves a thread the file removed that LiveDoc left alone, never deleting it', () => {
    const thread: ThreadSpec = { on: [2, 'five'], comments: [{ by: 'Ada', text: 'Five?' }] };
    const { result, after } = merge([DOC, [thread]], [DOC, [thread]], [DOC, []]);
    expect(threadsOf(after)).toEqual([
      {
        on: [2, 'five'],
        comments: [
          'Ada: Five?',
          'Ada: Resolved by sync: docs/Plan.fodt no longer holds this comment',
        ],
        resolved: true,
      },
    ]);
    expect(result.threadsResolved).toBe(1);
    expect(result.results).toContain('resolved 1 comment thread');
    expect(result.conflicts).toEqual([]);
  });

  it('resolves every thread of a file with every comment stripped, and leaves resolved ones be', () => {
    const threads: ThreadSpec[] = [
      {
        on: [1, 'two'],
        comments: [
          { by: 'Ada', text: 'Two?' },
          { by: 'Bo', text: 'Yes.' },
        ],
      },
      { on: [2, 'five'], comments: [{ by: 'Bo', text: 'Five?' }] },
      { on: [3, 'eight'], comments: [{ by: 'Cy', text: 'Done.' }], resolved: true },
    ];
    const { result, after } = merge([DOC, threads], [DOC, threads], [DOC, []]);
    expect(threadsOf(after).map((t) => [t.on, t.resolved, t.comments.length])).toEqual([
      [[1, 'two'], true, 3],
      [[2, 'five'], true, 2],
      [[3, 'eight'], true, 1],
    ]);
    expect(result.threadsResolved).toBe(2);
    expect(result.unapplied).toEqual([]);
    // Merged again from the same base, the file still bare: nothing more.
    let n = 100;
    const again = mergeFileText({
      state: after,
      format: 'odf',
      base: modelOf(DOC, threads),
      file: modelOf(DOC),
      path: 'docs/Plan.fodt',
      author: ADA,
      now: 60_000,
      newId: () => `id${++n}`,
    });
    expect(again.update).toBeNull();
    expect(again.threadsResolved).toBe(0);
  });

  it('keeps a thread the file removed that LiveDoc replied to, noted', () => {
    const thread: ThreadSpec = { on: [2, 'five'], comments: [{ by: 'Ada', text: 'Five?' }] };
    const { result, after } = merge(
      [DOC, [thread]],
      [DOC, [{ ...thread, comments: [...thread.comments, { by: 'Bo', text: 'Indeed.' }] }]],
      [DOC, []],
    );
    expect(threadsOf(after).map((t) => t.comments)).toEqual([
      ['Ada: Five?', 'Bo: Indeed.'],
      ['Ada: Not applied from docs/Plan.fodt: removed the comment "Five?"'],
    ]);
    expect(result.conflicts).toEqual([{ paragraph: 2, kind: 'comment' }]);
  });

  it('lists a thread LiveDoc removed that the file replied to', () => {
    const thread: ThreadSpec = { on: [2, 'five'], comments: [{ by: 'Ada', text: 'Five?' }] };
    const { result, after } = merge(
      [DOC, [thread]],
      [DOC, []],
      [DOC, [{ ...thread, comments: [...thread.comments, { by: 'Bo', text: 'Yes.' }] }]],
    );
    expect(threadsOf(after)).toEqual([]);
    expect(result.unapplied).toEqual([{ kind: 'a comment', paragraph: 2 }]);
  });

  it('lets a thread the file removed go when LiveDoc removed it too', () => {
    const thread: ThreadSpec = { on: [2, 'five'], comments: [{ by: 'Ada', text: 'Five?' }] };
    const { result } = merge([DOC, [thread]], [DOC, []], [DOC, []]);
    expect(result.update).toBeNull();
    expect(result.unapplied).toEqual([]);
  });

  it('adds nothing twice when the file is merged again', () => {
    const file: [string, ThreadSpec[]] = [
      DOC,
      [{ on: [1, 'two'], comments: [{ by: 'Bo', text: 'Why two?' }] }],
    ];
    const first = merge(
      [DOC, []],
      ['One two three.\n\nFour five six, LiveDoc.\n\nSeven eight.', []],
      file,
    );
    let n = 100;
    const again = mergeFileText({
      state: first.after,
      format: 'odf',
      base: modelOf(DOC),
      file: modelOf(...file),
      path: 'docs/Plan.fodt',
      author: ADA,
      now: 60_000,
      newId: () => `id${++n}`,
    });
    expect(again.update).toBeNull();
    expect(again.results).toEqual(['nothing to merge']);
  });

  it('merges a thread in a table cell', () => {
    const table = 'Intro.\n\n| A | B |\n| --- | --- |\n| one cell | two cell |';
    const { after } = merge(
      [table, []],
      ['Intro, edited.\n\n| A | B |\n| --- | --- |\n| one cell | two cell |', []],
      [table, [{ on: [5, 'cell'], comments: [{ by: 'Bo', text: 'Cell?' }] }]],
    );
    expect(threadsOf(after)).toEqual([
      { on: [5, 'cell'], comments: ['Bo: Cell?'], resolved: false },
    ]);
  });

  it('merges LiveDoc’s own threads and the file’s alike to nothing', () => {
    const thread: ThreadSpec = { on: [1, 'One'], comments: [{ by: 'Ada', text: 'Hi.' }] };
    const { result } = merge([DOC, [thread]], [DOC, [thread]], [DOC, [thread]]);
    expect(result.update).toBeNull();
    expect(result.unapplied).toEqual([]);
  });

  it('lists the file’s comments in a baseless merge', () => {
    const { result, after } = merge(
      null,
      [DOC, []],
      [DOC, [{ on: [1, 'two'], comments: [{ by: 'Bo', text: 'Why two?' }] }]],
    );
    expect(threadsOf(after)).toEqual([]);
    expect(result.unapplied).toContainEqual({ kind: 'a comment' });
  });

  it('resolves the threads it added on revert', () => {
    const { result, after } = merge(
      [DOC, []],
      [DOC, []],
      [DOC, [{ on: [1, 'two'], comments: [{ by: 'Bo', text: 'Why two?' }] }]],
    );
    const undo = revertTextChangeset(after, UndoSteps.encode(result.step), result.threads);
    expect(threadsOf(undo ? [...after, undo] : after)[0]!.resolved).toBe(true);
  });

  it('lists a change of a thread in another document tab', () => {
    const thread: ThreadSpec = {
      on: ['other', 'another'],
      comments: [{ by: 'Ada', text: 'Here?' }],
    };
    const { result } = merge(
      [DOC, [thread]],
      [DOC, [thread]],
      [DOC, [{ ...thread, resolved: true }]],
    );
    expect(result.unapplied).toContainEqual({ kind: 'a comment' });
  });

  it('lists replies past a thread’s most comments', () => {
    const first = { by: 'Ada', text: 'Many?' };
    const mine = Array.from({ length: TEXT_DOCUMENT_THREAD_COMMENTS_MAX - 1 }, (_, i) => ({
      by: 'Ada',
      text: `Reply ${i}.`,
    }));
    const { result, after } = merge(
      [DOC, [{ on: [1, 'two'], comments: [first] }]],
      [DOC, [{ on: [1, 'two'], comments: [first, ...mine] }]],
      [DOC, [{ on: [1, 'two'], comments: [first, { by: 'Bo', text: 'One more.' }] }]],
    );
    expect(threadsOf(after)[0]!.comments).toHaveLength(TEXT_DOCUMENT_THREAD_COMMENTS_MAX);
    expect(result.unapplied).toEqual([{ kind: 'a comment', paragraph: 1 }]);
  });

  it('quotes a long first comment of a removed thread in part', () => {
    const text = 'A long comment, '.repeat(8);
    const thread: ThreadSpec = { on: [2, 'five'], comments: [{ by: 'Ada', text }] };
    const { after } = merge(
      [DOC, [thread]],
      [DOC, [{ ...thread, comments: [...thread.comments, { by: 'Bo', text: 'Yes.' }] }]],
      [DOC, []],
    );
    expect(threadsOf(after)[1]!.comments).toEqual([
      `Ada: Not applied from docs/Plan.fodt: removed the comment "${text.slice(0, MERGE_COMMENT_QUOTE_MAX - 1)}…"`,
    ]);
  });

  it('anchors a thread on a picture at a paragraph’s start and end', () => {
    const { after } = merge(
      ['One two', [], true],
      ['One two', [], true],
      [
        'One two',
        [
          { on: [1, '\uFFFCOne'], comments: [{ by: 'Bo', text: 'First.' }] },
          { on: [1, 'two\uFFFC'], comments: [{ by: 'Bo', text: 'Last.' }] },
        ],
        true,
      ],
    );
    expect(threadsOf(after).map((t) => t.on)).toEqual([
      [1, '\uFFFCOne'],
      [1, 'two\uFFFC'],
    ]);
  });
});
