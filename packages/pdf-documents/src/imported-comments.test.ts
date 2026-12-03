// docs/specs/035-pdf-documents/comments.md "Import comments": one change for everyone; a mark already here skipped with
// its thread, so importing twice adds nothing; each thread the room's, its comments as the file wrote them; counted
// as readers count comments: each mark added and each reply in its thread.
import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { FILE_AUTHOR_COLOUR, type OfficeComment } from '@livedoc/document';
import type { FileThread } from './file-threads';
import { ImportedComments } from './imported-comments';
import { PdfLiveChanges } from './live-changes';
import { Mark } from './mark';
import { PageName } from './page-name';
import { PdfThreads } from './threads';

const PAGE = PageName.ofObject(3);
const square = (id: string) =>
  Mark.shape('rectangle', {
    page: PAGE,
    colour: '#ff0000',
    opacity: 1,
    author: 'Kim',
    createdAt: 1,
    id,
    rect: [10, 10, 50, 50],
    width: 1,
  })!;
const said = (id: string, text: string, at: number): OfficeComment => ({
  id,
  text,
  at,
  author: { name: 'Kim', colour: FILE_AUTHOR_COLOUR, fromFile: true },
});
const thread = (mark: string, resolved: boolean, ...comments: OfficeComment[]): FileThread => ({
  mark,
  page: PAGE,
  resolved,
  comments: comments.map((comment) => ({ comment, written: false })),
  states: [],
});
const kim = { name: 'Kim', fromFile: true } as const;

const ORIGIN = 'import-test';

describe('ImportedComments.apply', () => {
  it('adds the marks and their threads in one change, counting each mark and reply', () => {
    const doc = PdfLiveChanges.load();
    const changes = vi.fn<(transaction: Y.Transaction) => void>();
    doc.on('afterTransaction', changes);
    const applied = ImportedComments.apply(
      doc,
      {
        marks: [square('a'), square('b')],
        threads: [
          {
            ...thread(
              'a',
              true,
              said('a', 'Check', 1),
              said('r1', 'Done', 2),
              said('r2', 'Thanks', 3),
            ),
            states: [
              { state: { id: 's1', state: 'Rejected', at: 2, by: kim }, written: false },
              { state: { id: 's2', state: 'Completed', at: 4, by: kim }, written: false },
            ],
          },
          thread('gone', false, said('g', 'No mark', 1)),
          thread('b', false),
        ],
      },
      ORIGIN,
    );
    expect(applied).toEqual({ count: 4, marks: 2, threads: 1, already: 0, refused: 0 });
    expect(changes).toHaveBeenCalledTimes(1);
    expect(changes.mock.calls[0]![0].origin).toBe(ORIGIN);
    expect(PdfLiveChanges.marks(doc).map((m) => m.id)).toEqual(['a', 'b']);
    const [kept] = PdfThreads.read(doc);
    expect(kept).toMatchObject({ mark: 'a', resolved: true });
    expect(kept!.states.map((s) => [s.state, s.by])).toEqual([
      ['Rejected', kim],
      ['Completed', kim],
    ]);
    expect(kept!.comments.map((c) => [c.text, c.author.fromFile])).toEqual([
      ['Check', true],
      ['Done', true],
      ['Thanks', true],
    ]);
  });

  it('adds nothing twice: a mark the live changes hold is skipped with its thread', () => {
    const doc = PdfLiveChanges.load();
    const file = {
      marks: [square('a'), square('f'), square('a')],
      threads: [thread('f', false, said('f', 'x', 1))],
    };
    expect(ImportedComments.apply(doc, file, ORIGIN)).toEqual({
      count: 2,
      marks: 2,
      threads: 1,
      already: 1,
      refused: 0,
    });
    expect(ImportedComments.apply(doc, file, ORIGIN)).toMatchObject({ count: 0, already: 3 });
    expect(PdfThreads.read(doc)).toHaveLength(1);
  });

  it('counts a mark refused past the cap, without its thread', () => {
    const doc = new Y.Doc();
    // The live changes hold PDF_MAX_MARKS already.
    vi.spyOn(PdfLiveChanges, 'addMark').mockReturnValueOnce('pdf_too_many_marks');
    const applied = ImportedComments.apply(
      doc,
      { marks: [square('over')], threads: [thread('over', false, said('o', 'x', 1))] },
      ORIGIN,
    );
    expect(applied).toEqual({ count: 0, marks: 0, threads: 0, already: 0, refused: 1 });
    expect(PdfThreads.read(doc)).toEqual([]);
  });
});
