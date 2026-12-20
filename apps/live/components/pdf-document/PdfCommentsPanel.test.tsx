// @vitest-environment jsdom
// docs/specs/035-pdf-documents/comments.md "The comments panel": every thread by its anchor's label, a press going to
// it, a resolved one reopened by whoever may comment, how to add one when there are none, and the search, filters and
// Clear all (⌘8) the PDF turns on; redaction-and-protection.md "A redaction mark": the Redactions list heads it.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { OfficePanelsState } from '@/lib/office/useOfficePanels';
import {
  Mark,
  PageName,
  PdfLiveChanges,
  PdfThreads,
  RedactionLook,
  type PageInfo,
} from '@livedoc/pdf-documents';
import { ReviewFilters, type ReviewThreadRow } from '@/lib/office/review/comment-filters';
import type { PdfPageChoosing } from '@/lib/pdf-document/usePdfMarkSelection';
import type { PdfReadingState } from '@/lib/pdf-document/usePdfReading';
import { ReviewRefine } from '@/lib/office/review/comment-refine';
import type { PdfCommentFiltersState } from '@/lib/pdf-document/usePdfCommentFilters';
import type { PdfThreadsState } from '@/lib/pdf-document/usePdfThreads';
import { addHint, clearKeys, PdfCommentsPanel } from './PdfCommentsPanel';

const panels = {
  width: 320,
  setWidth: vi.fn(),
  saveWidth: vi.fn(),
  close: vi.fn(),
  focusNonce: 0,
} as unknown as OfficePanelsState;

const row = (id: string, resolved: boolean) => ({
  id,
  label: `on 'words', page 1`,
  deleted: false,
  resolved,
  group: '',
  comments: [{ id: `c${id}`, text: 'Why?', createdAt: 1, authorName: 'Ada', authorColor: '#123' }],
  assignee: null,
});

const threads = (rows: ReturnType<typeof row>[], marks: ReadonlyMap<string, Mark> = new Map()) =>
  ({
    rows,
    marks,
    go: vi.fn(),
    reopen: vi.fn(),
  }) as unknown as PdfThreadsState;

const filters = (refine: ReviewRefine = ReviewRefine.initial) =>
  ({
    filters: ReviewFilters.initial,
    setFilters: vi.fn(),
    refine,
    setRefine: vi.fn(),
    clearAll: vi.fn(),
    actions: {},
  }) as unknown as PdfCommentFiltersState;

const reading = {
  decorate: (rows: readonly ReviewThreadRow[]) => rows,
  cardReading: vi.fn(),
} as unknown as PdfReadingState;

const PAGES = [
  { name: PageName.ofObject(3), width: 612, height: 792 },
  { name: PageName.ofObject(4), width: 612, height: 792 },
] as unknown as PageInfo[];

const ADA = { key: 'k', name: 'Ada', colour: '#123', mayDeleteAny: false };

describe('PdfCommentsPanel', () => {
  it('lists the threads by their anchors, going to one and reopening a resolved one', () => {
    const state = threads([row('m1', false), row('m2', true)]);
    render(
      <PdfCommentsPanel
        panels={panels}
        threads={state}
        filters={filters()}
        reading={reading}
        choosing={null}
        pages={PAGES}
        doc={null}
        commenter={ADA}
        selfUserId={null}
      />,
    );
    fireEvent.click(
      screen.getAllByRole('button', { name: "Go to comment by Ada on “on 'words', page 1”" })[0]!,
    );
    expect(state.go).toHaveBeenCalledWith('m1');
    fireEvent.click(screen.getByRole('button', { name: 'Reopen comment by Ada' }));
    expect(state.reopen).toHaveBeenCalledWith('m2');
  });

  it('heads the list with the Redactions, a row going to its mark and choosing it', () => {
    const redaction = Mark.redaction({
      id: 'r1',
      page: PAGES[1]!.name,
      quads: [Mark.quadOf([72, 700, 200, 720])],
      text: 'Ada',
      colour: '#c0392b',
      opacity: 1,
      ...RedactionLook.first(),
      author: 'Ada',
      createdAt: 1,
    })!;
    const state = threads([], new Map([[redaction.id, redaction]]));
    const choosing = { choose: vi.fn() } as unknown as PdfPageChoosing;
    render(
      <PdfCommentsPanel
        panels={panels}
        threads={state}
        filters={filters()}
        reading={reading}
        choosing={choosing}
        pages={PAGES}
        doc={null}
        commenter={ADA}
        selfUserId={null}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Page 2: ‘Ada’', hidden: true }));
    expect(state.go).toHaveBeenCalledWith('r1');
    expect(choosing.choose).toHaveBeenCalledWith(1, 'r1', false);
  });

  it('says how to add one when there are none, and nothing of it to a reader', () => {
    const { unmount } = render(
      <PdfCommentsPanel
        panels={panels}
        threads={threads([])}
        filters={filters()}
        reading={reading}
        choosing={null}
        pages={PAGES}
        doc={null}
        commenter={ADA}
        selfUserId={null}
      />,
    );
    expect(screen.getByText(addHint())).toBeTruthy();
    unmount();
    render(
      <PdfCommentsPanel
        panels={panels}
        threads={threads([])}
        filters={filters()}
        reading={reading}
        choosing={null}
        pages={PAGES}
        doc={null}
        commenter={null}
        selfUserId={null}
      />,
    );
    expect(screen.queryByText(addHint())).toBeNull();
  });

  it('searches, says how many it shows, and clears all by its button', () => {
    const state = filters({ ...ReviewRefine.initial, search: 'nothing' });
    render(
      <PdfCommentsPanel
        panels={panels}
        threads={threads([row('m1', false)])}
        filters={state}
        reading={reading}
        choosing={null}
        pages={PAGES}
        doc={null}
        commenter={ADA}
        selfUserId={null}
      />,
    );
    expect(screen.getByText('0 of 1 comment')).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search comments' }), {
      target: { value: 'why' },
    });
    expect(state.setRefine).toHaveBeenCalledWith({ ...ReviewRefine.initial, search: 'why' });
    const clear = screen.getByRole('button', { name: 'Clear all' });
    expect(clear.getAttribute('aria-keyshortcuts')).toBe(clearKeys().aria);
    fireEvent.click(clear);
    expect(state.clearAll).toHaveBeenCalled();
  });

  // comments.md "The comments panel": Marks without comments; a press goes to the mark and chooses it.
  it('goes to a mark without comments and chooses it', () => {
    const bare = {
      id: 'b',
      label: 'on an area, page 2',
      deleted: false,
      resolved: false,
      group: '',
      comments: [],
      bare: true as const,
      anchorKind: 'Rectangle',
    };
    const state = {
      ...threads([row('m1', false)]),
      rows: [row('m1', false), bare],
      marks: new Map([['b', { id: 'b', page: PAGES[1]!.name }]]),
    } as unknown as PdfThreadsState;
    const choose = vi.fn();
    render(
      <PdfCommentsPanel
        panels={panels}
        threads={state}
        filters={{ ...filters(), filters: { ...ReviewFilters.initial, state: 'bare' } }}
        reading={reading}
        choosing={{ choose } as unknown as PdfPageChoosing}
        pages={PAGES}
        doc={null}
        commenter={ADA}
        selfUserId={null}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go to Rectangle on an area, page 2' }));
    expect(state.go).toHaveBeenCalledWith('b');
    expect(choose).toHaveBeenCalledWith(1, 'b', false);
  });
});

// comments.md "The comments panel": the menu's Resolve all (anyone who may comment) and Delete all (an Editor's, asked
// first) act on the listed threads; a thread only the file holds stays as the file has it.
describe('PdfCommentsPanel, the menu', () => {
  const live = () => {
    const doc = PdfLiveChanges.load();
    for (const mark of ['m1', 'm2'])
      PdfThreads.begin(
        doc,
        mark,
        { id: `c${mark}`, text: 'Why?', at: 1, author: { key: 'k', name: 'Ada', colour: '#123' } },
        null,
      );
    return doc;
  };
  const show = (
    doc: ReturnType<typeof live>,
    commenter: typeof ADA | null,
    summary: Parameters<typeof PdfCommentsPanel>[0]['summary'] = null,
    onImport: Parameters<typeof PdfCommentsPanel>[0]['onImport'] = null,
  ) =>
    render(
      <PdfCommentsPanel
        panels={panels}
        threads={threads([row('m1', false), row('m2', false), row('file', false)])}
        filters={filters()}
        reading={reading}
        choosing={null}
        pages={PAGES}
        doc={doc}
        commenter={commenter}
        selfUserId={null}
        summary={summary}
        onImport={onImport}
      />,
    );
  const more = () => screen.getByRole('button', { name: 'More comment actions' });

  it('resolves every listed thread LiveDoc holds', () => {
    const doc = live();
    show(doc, ADA);
    fireEvent.click(more());
    expect(screen.queryByRole('menuitem', { name: 'Delete all' })).toBeNull();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Resolve all' }));
    expect(PdfThreads.read(doc).every((t) => t.resolved)).toBe(true);
    cleanup();
    show(doc, ADA);
    fireEvent.click(more());
    expect(
      screen.getByRole('menuitem', { name: 'Resolve all' }).getAttribute('aria-disabled'),
    ).toBe('true');
  });

  it('deletes every listed thread for an Editor, once asked', () => {
    const doc = live();
    show(doc, { ...ADA, mayDeleteAny: true });
    fireEvent.click(more());
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete all' }));
    expect(screen.getByText('Delete 2 comment threads?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(PdfThreads.read(doc)).toHaveLength(2);
    fireEvent.click(more());
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete all' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(PdfThreads.read(doc)).toHaveLength(0);
  });

  it('offers a reader no menu', () => {
    show(live(), null);
    expect(screen.queryByRole('button', { name: 'More comment actions' })).toBeNull();
  });

  // comments.md "The comments panel", "Summary": Print with comments and Download a summary, for a reader too.
  it('prints with comments, and downloads a summary of the listed threads, for a reader', () => {
    const summary = {
      offer: { copyOut: true, printable: true, threads: true },
      download: vi.fn(),
      print: vi.fn(),
      exportComments: vi.fn(),
    };
    show(live(), null, summary);
    fireEvent.click(more());
    fireEvent.click(screen.getByRole('menuitem', { name: 'Print with comments' }));
    expect(summary.print).toHaveBeenCalled();
    fireEvent.click(more());
    fireEvent.click(screen.getByRole('menuitem', { name: 'Download a summary as PDF' }));
    expect(summary.download).toHaveBeenLastCalledWith(
      [
        expect.objectContaining({ id: 'm1' }),
        expect.objectContaining({ id: 'm2' }),
        expect.objectContaining({ id: 'file' }),
      ],
      'pdf',
    );
    fireEvent.click(more());
    fireEvent.click(screen.getByRole('menuitem', { name: 'Download a summary as text' }));
    expect(summary.download).toHaveBeenLastCalledWith(expect.any(Array), 'txt');
    expect(screen.queryByRole('menuitem', { name: /Export comments/ })).toBeNull();
  });

  // comments.md "Import comments": an Editor chooses a file, which is handed on, and the chooser is cleared.
  it('imports the comments file an Editor chooses', () => {
    const onImport = vi.fn();
    show(live(), { ...ADA, mayDeleteAny: true }, null, onImport);
    const chooser = screen.getByLabelText<HTMLInputElement>('Comments file to import');
    const click = vi.spyOn(chooser, 'click');
    fireEvent.click(more());
    fireEvent.click(screen.getByRole('menuitem', { name: 'Import comments…' }));
    expect(click).toHaveBeenCalled();
    expect(chooser.accept).toBe('.xfdf,.fdf,application/vnd.adobe.xfdf,application/vnd.fdf');
    const chosen = new File(['<xfdf/>'], 'c.xfdf');
    fireEvent.change(chooser, { target: { files: [chosen] } });
    expect(onImport).toHaveBeenCalledWith(chosen);
    fireEvent.change(chooser, { target: { files: [] } });
    expect(onImport).toHaveBeenCalledTimes(1);
  });

  // comments.md "Importing and exporting": Export comments, for anyone who may comment, of the listed threads.
  it('exports the listed threads as XFDF and as FDF', () => {
    const summary = {
      offer: { copyOut: true, printable: true, threads: true },
      download: vi.fn(),
      print: vi.fn(),
      exportComments: vi.fn(),
    };
    show(live(), ADA, summary);
    fireEvent.click(more());
    fireEvent.click(screen.getByRole('menuitem', { name: 'Export comments as XFDF' }));
    expect(summary.exportComments).toHaveBeenLastCalledWith(
      [
        expect.objectContaining({ id: 'm1' }),
        expect.objectContaining({ id: 'm2' }),
        expect.objectContaining({ id: 'file' }),
      ],
      'xfdf',
    );
    fireEvent.click(more());
    fireEvent.click(screen.getByRole('menuitem', { name: 'Export comments as FDF' }));
    expect(summary.exportComments).toHaveBeenLastCalledWith(expect.any(Array), 'fdf');
  });
});
