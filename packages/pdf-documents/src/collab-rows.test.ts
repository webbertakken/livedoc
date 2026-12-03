// docs/specs/013-workspace/inbox.md §2.7 (D708): what a PDF's threads put in the collaboration index; a row's label
// by what its mark is, never a page number.
import { describe, expect, it } from 'vitest';
import type { OfficeComment } from '@livedoc/document';
import { INBOX_QUOTE_MAX } from '@livedoc/document';
import { pdfCollabRows, pdfThreadLabel } from './collab-rows';
import { Mark } from './mark';
import { PageName } from './page-name';
import type { PdfThread } from './threads';

const BASE = {
  page: PageName.ofObject(3),
  colour: '#fdf1a9',
  opacity: 1,
  author: 'Ada',
  createdAt: 1_795_000_000_000,
};
const QUAD = [72, 720, 172, 720, 72, 700, 172, 700] as const;

const highlight = (id: string, text: string) =>
  Mark.highlight({ ...BASE, id, quads: [QUAD], text })!;
const note = Mark.note({ ...BASE, id: 'n', rect: [100, 600, 120, 620] })!;
const square = Mark.shape('rectangle', { ...BASE, id: 'r', rect: [100, 100, 200, 200], width: 2 })!;

const priya = { userId: 'u-priya', memberId: 'm-priya', name: 'Priya Kaur', handle: 'priya-kaur' };

const comment = (id: string, at: number, extra: Partial<OfficeComment> = {}): OfficeComment => ({
  id,
  text: `Text of ${id}`,
  at,
  author: { key: 'k-ada', name: 'Ada', colour: '#112233' },
  ...extra,
});

const thread = (mark: string, comments: OfficeComment[], resolved = false): PdfThread => ({
  mark,
  resolved,
  comments,
  states: [],
});

describe('pdfThreadLabel', () => {
  it("calls a stretch of text's thread by its words, on one line", () => {
    expect(pdfThreadLabel(highlight('h', ' quarterly\nresults '))).toBe('quarterly results');
  });

  it('cuts long words at a word to INBOX_QUOTE_MAX', () => {
    const label = pdfThreadLabel(highlight('h', 'results '.repeat(40)));
    expect(label.length).toBeLessThanOrEqual(INBOX_QUOTE_MAX);
    expect(label.endsWith('…')).toBe(true);
  });

  it('calls an Insert text\'s thread by its text, and one with none "Comment"', () => {
    const insert = (text: string) => Mark.insert({ ...BASE, id: 'i', rect: [1, 1, 5, 5], text })!;
    expect(pdfThreadLabel(insert('results'))).toBe('results');
    expect(pdfThreadLabel(insert(''))).toBe('Comment');
  });

  it('calls a Note\'s thread "Note"', () => {
    expect(pdfThreadLabel(note)).toBe('Note');
  });

  it('calls any other mark\'s thread, a text mark with no words and a gone mark\'s "Comment"', () => {
    expect(pdfThreadLabel(square)).toBe('Comment');
    expect(pdfThreadLabel(highlight('h', '  '))).toBe('Comment');
    expect(pdfThreadLabel(undefined)).toBe('Comment');
  });
});

describe('pdfCollabRows', () => {
  const marks = new Map<string, Mark>([
    ['h', highlight('h', 'quarterly results')],
    ['n', note],
  ]);

  it('makes a row a thread, by its mark, labelled by what the mark is', () => {
    const rows = pdfCollabRows(
      [
        thread('h', [comment('a', 1)]),
        thread('n', [comment('b', 2)]),
        thread('gone', [comment('c', 3)]),
      ],
      marks,
      null,
    );
    expect(rows.threads.map((r) => [r.elementId, r.elementLabel])).toEqual([
      ['h', 'quarterly results'],
      ['n', 'Note'],
      ['gone', 'Comment'],
    ]);
    expect(rows.threads[0]).toMatchObject({
      resolved: false,
      commentCount: 1,
      participantIds: ['k-ada'],
      latestText: 'Text of a',
    });
  });

  it("makes an action of an assigned thread, done once it is resolved, in the document's team", () => {
    const rows = pdfCollabRows(
      [thread('h', [comment('a', 1, { assignee: priya, mentions: [priya] })], true)],
      marks,
      'team-1',
    );
    expect(rows.threads[0]!.mentionedIds).toEqual(['u-priya', 'm-priya']);
    expect(rows.actions).toEqual([
      expect.objectContaining({
        elementId: 'h',
        actionId: 'a',
        elementLabel: 'quarterly results',
        status: 'done',
        assigneeUserId: 'u-priya',
        assignerId: 'k-ada',
        teamId: 'team-1',
      }),
    ]);
  });
});
