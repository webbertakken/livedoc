import { describe, expect, it } from 'vitest';
import { writeMarkdown } from '../exports/markdown';
import { readMarkdownImport } from '../imports/markdown';
import { readLiveDocument } from '../live/live-read';
import { readLiveReport } from '../live/live-report';
import * as Y from 'yjs';
import { tabFragment } from '../live/live-root';
import { paragraphElementsOf } from '../live/live-tables';
import { liveTabList } from '../live/live-tabs';
import { LiveThreads } from '../live/live-threads';
import { ReportBuilder } from '../report';
import { TextDocumentState } from '../text-document-state';
import { threadPlace } from './comment-places';
import { applyFileChangeset } from './file-changeset';
import { paragraphText } from './merge-side';
import { revertTextChangeset } from './revert';
import { UndoSteps } from '../versions/undo-step';

// docs/specs/027-repositories/native-files.md "A text document": only the file moved, so its whole model replaces the
// tab's state as one changeset, reverted as any changeset is.

const modelOf = (markdown: string) => readMarkdownImport(markdown, new ReportBuilder());
const stateOf = (markdown: string): Uint8Array[] => [
  TextDocumentState.fromDocument(modelOf(markdown)),
];
const markdownOf = (state: readonly Uint8Array[]) =>
  writeMarkdown(readLiveDocument(TextDocumentState.load(state), 'odf'));

const RESOLVER = {
  path: 'docs/Plan.fodt',
  author: { key: 'k1', name: 'Ada', colour: '#123456' },
  now: 9_000,
  newId: (() => {
    let n = 0;
    return () => `id${++n}`;
  })(),
};

/** A state of the markdown with a thread on each [paragraph, words, first comment, resolved]. */
function threaded(
  markdown: string,
  threads: [number, string, string, boolean?, string[]?][],
): Uint8Array[] {
  const doc = TextDocumentState.load(stateOf(markdown));
  const tab = liveTabList(doc)[0]!.id;
  const paragraphs = paragraphElementsOf(tabFragment(doc, tab));
  threads.forEach(([p, words, text, resolved, replies = []], k) => {
    const run = paragraphs[p - 1]!.toArray()[0] as Y.XmlText;
    const from = paragraphText(paragraphs[p - 1]!).indexOf(words);
    LiveThreads.begin(
      doc,
      {
        id: `t${k}`,
        tab,
        ...LiveThreads.anchorFor(run, from, from + words.length),
        quote: words,
        comment: {
          id: `c${k}`,
          text,
          at: 1000 + k,
          author: { name: 'Bo', colour: '#6b7280', fromFile: true },
        },
      },
      null,
    );
    replies.forEach((reply, i) =>
      LiveThreads.reply(
        doc,
        `t${k}`,
        {
          id: `c${k}.${i}`,
          text: reply,
          at: 2000 + i,
          author: { name: 'Cy', colour: '#6b7280', fromFile: true },
        },
        null,
      ),
    );
    if (resolved) LiveThreads.resolve(doc, `t${k}`, true, null);
  });
  return [Y.encodeStateAsUpdate(doc)];
}

/** Each thread: the words it covers now, whether resolved, its comments. */
function threadsIn(state: readonly Uint8Array[]) {
  const doc = TextDocumentState.load(state);
  const paragraphs = paragraphElementsOf(tabFragment(doc, liveTabList(doc)[0]!.id));
  return LiveThreads.read(doc).map((t): [string, string | null, boolean, string[]] => {
    const place = threadPlace(doc, t, paragraphs);
    const text =
      place && place.start.paragraph === place.end.paragraph
        ? paragraphText(place.start.paragraph).slice(place.start.offset, place.end.offset)
        : null;
    return [t.id, text, t.resolved, t.comments.map((c) => c.text)];
  });
}

const BASE = stateOf('# Plan\n\nHello world.\n\n| Name | Role |\n| --- | --- |\n| Ada | Lead |\n');

describe('applyFileChangeset', () => {
  it('makes the state read as the file, tables and formatting included', () => {
    const file = modelOf(
      '# Plan v2\n\nHello **bold** world.\n\n| Name |\n| --- |\n| Bo |\n\nA new paragraph.\n',
    );
    const result = applyFileChangeset({
      state: BASE,
      document: file,
      imported: null,
      format: 'odf',
      resolver: RESOLVER,
    });
    expect(result.ok).toBe(true);
    expect(result.results).toEqual([`replaced ¶1..¶${file.body.length}`]);
    expect(markdownOf([...BASE, result.update!])).toBe(writeMarkdown(file));
  });

  it('says ¶1 alone for a one-paragraph file', () => {
    const file = modelOf('Only this.');
    const result = applyFileChangeset({
      state: BASE,
      document: file,
      imported: null,
      format: 'odf',
      resolver: RESOLVER,
    });
    expect(result.results).toEqual(['replaced ¶1']);
  });

  it('is undone by its revert, restoring the state before it', () => {
    const file = modelOf('Something else entirely.');
    const result = applyFileChangeset({
      state: BASE,
      document: file,
      imported: null,
      format: 'odf',
      resolver: RESOLVER,
    });
    const after = [...BASE, result.update!];
    const revert = revertTextChangeset(after, UndoSteps.encode(result.step), result.threads)!;
    expect(markdownOf([...after, revert])).toBe(markdownOf(BASE));
  });

  it('records what reading the file dropped and kept', () => {
    const imported = { type: 'fodt', dropped: [], kept: null };
    const result = applyFileChangeset({
      state: BASE,
      document: modelOf('A.'),
      imported,
      format: 'odf',
      resolver: RESOLVER,
    });
    const report = readLiveReport(TextDocumentState.load([...BASE, result.update!]));
    expect(report.imported).toEqual(imported);
  });
});

describe('applyFileChangeset, unchanged', () => {
  it('changes nothing for a file that reads as the state already does', () => {
    const same = modelOf(
      '# Plan\n\nHello world.\n\n| Name | Role |\n| --- | --- |\n| Ada | Lead |\n',
    );
    const result = applyFileChangeset({
      state: BASE,
      document: same,
      imported: null,
      format: 'odf',
      resolver: RESOLVER,
    });
    expect(result.update).toBeNull();
    expect(UndoSteps.isEmpty(result.step)).toBe(true);
  });
});

describe('applyFileChangeset, comment threads', () => {
  const MD = 'First paragraph here.\n\nSecond paragraph here.';
  const STATE = () =>
    threaded(MD, [
      [1, 'paragraph', 'Kept by the file.'],
      [2, 'Second', 'Stripped by the file.'],
      [2, 'here', 'Already done.', true],
    ]);
  /** The file: its first paragraph edited, holding only the first thread. */
  const FILE = () =>
    readLiveDocument(
      TextDocumentState.load(
        threaded('First paragraph here.\n\nThe Second paragraph here, edited.', [
          [1, 'paragraph', 'Kept by the file.'],
        ]),
      ),
      'odf',
    );

  it('keeps a thread the file lacks, resolved at the same words, never deleting it', () => {
    const state = STATE();
    const result = applyFileChangeset({
      state,
      document: FILE(),
      imported: null,
      format: 'odf',
      resolver: RESOLVER,
    });
    const sync = 'Resolved by sync: docs/Plan.fodt no longer holds this comment';
    expect(threadsIn([...state, result.update!]).sort()).toEqual(
      [
        [expect.any(String), 'paragraph', false, ['Kept by the file.']],
        ['t1', 'Second', true, ['Stripped by the file.', sync]],
        ['t2', 'here', true, ['Already done.']],
      ].sort(),
    );
    expect(result.threadsResolved).toBe(1);
    expect(result.threadsRemoved).toBe(0);
    expect(result.results).toContain('resolved 1 comment thread');
  });

  it('keeps every thread of a file with every comment stripped', () => {
    const state = STATE();
    const bare = modelOf(MD);
    const result = applyFileChangeset({
      state,
      document: bare,
      imported: null,
      format: 'odf',
      resolver: RESOLVER,
    });
    const after = threadsIn([...state, result.update!]);
    expect(after.map(([id, text, resolved]) => [id, text, resolved])).toEqual([
      ['t0', 'paragraph', true],
      ['t1', 'Second', true],
      ['t2', 'here', true],
    ]);
    expect(result.threadsResolved).toBe(2);
  });

  it('removes them only when the file is taken, saying how many', () => {
    const state = STATE();
    const result = applyFileChangeset({
      state,
      document: modelOf(MD),
      imported: null,
      format: 'odf',
      resolver: RESOLVER,
      take: true,
    });
    expect(threadsIn([...state, result.update!])).toEqual([]);
    expect(result.threadsRemoved).toBe(3);
    expect(result.results).toEqual(['replaced ¶1..¶2', 'removed 3 comment threads']);
  });

  it('keeps a thread whose paragraph the file no longer holds at the start of the tab', () => {
    const state = threaded(MD, [[2, 'Second', 'Its paragraph goes.']]);
    const result = applyFileChangeset({
      state,
      document: modelOf('Wholly new words.'),
      imported: null,
      format: 'odf',
      resolver: RESOLVER,
    });
    expect(threadsIn([...state, result.update!]).map(([id, , resolved]) => [id, resolved])).toEqual(
      [['t0', true]],
    );
  });
});

describe('applyFileChangeset, replies the file removed', () => {
  const MD = 'First paragraph here.\n\nSecond paragraph here.';
  const REPLIES = ['One reply.', 'A second reply, long enough to be cut in the report.'];
  const STATE = () => threaded(MD, [[1, 'paragraph', 'Why?', false, REPLIES]]);
  const fileWith = (replies: string[]) =>
    readLiveDocument(
      TextDocumentState.load(threaded(MD, [[1, 'paragraph', 'Why?', false, replies]])),
      'odf',
    );
  const send = (state: Uint8Array[], replies: string[], take = false) =>
    applyFileChangeset({
      state,
      document: fileWith(replies),
      imported: null,
      format: 'odf',
      resolver: RESOLVER,
      take,
    });

  it('removes a reply the file removed, naming it', () => {
    const state = STATE();
    const result = send(state, ['One reply.']);
    expect(threadsIn([...state, result.update!]).map((t) => t[3])).toEqual([
      ['Why?', 'One reply.'],
    ]);
    expect(result.repliesRemoved).toEqual([
      { author: 'Cy', words: 'A second reply, long enough to be cut i…' },
    ]);
    expect(result.results).toContain('removed 1 reply');
    expect(result.conflicts).toEqual([]);
  });

  it('keeps every reply when the file removed them all, noted as stripping', () => {
    const state = STATE();
    const result = send(state, []);
    const after = threadsIn([...state, result.update!]).map((t) => t[3]);
    expect(after).toEqual([
      ['Why?', ...REPLIES],
      ['Not applied from docs/Plan.fodt: removed every reply of the comment "Why?"'],
    ]);
    expect(result.repliesRemoved).toEqual([]);
    expect(result.conflicts).toEqual([{ paragraph: 1, kind: 'comment' }]);
    expect(result.threads).toHaveLength(1);
  });

  it('removes and names them all when the file is taken', () => {
    const state = STATE();
    const result = send(state, [], true);
    expect(threadsIn([...state, result.update!]).map((t) => t[3])).toEqual([['Why?']]);
    expect(result.repliesRemoved.map((r) => r.words)).toEqual([
      'One reply.',
      'A second reply, long enough to be cut i…',
    ]);
    expect(result.results).toEqual(['replaced ¶1..¶2', 'removed 2 replies']);
  });
});
