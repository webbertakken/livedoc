// @vitest-environment jsdom
// docs/specs/035-pdf-documents/comments.md "The comments panel": every thread by its anchor's label, a press going to
// it, a resolved one reopened by whoever may comment, and how to add one when there are none.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { OfficePanelsState } from '@/lib/office/useOfficePanels';
import { ReviewFilters } from '@/lib/office/review/comment-filters';
import type { PdfThreadsState } from '@/lib/pdf-document/usePdfThreads';
import { addHint, PdfCommentsPanel } from './PdfCommentsPanel';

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

const threads = (rows: ReturnType<typeof row>[]) =>
  ({
    rows,
    filters: ReviewFilters.initial,
    setFilters: vi.fn(),
    go: vi.fn(),
    reopen: vi.fn(),
  }) as unknown as PdfThreadsState;

const ADA = { key: 'k', name: 'Ada', colour: '#123', mayDeleteAny: false };

describe('PdfCommentsPanel', () => {
  it('lists the threads by their anchors, going to one and reopening a resolved one', () => {
    const state = threads([row('m1', false), row('m2', true)]);
    render(<PdfCommentsPanel panels={panels} threads={state} commenter={ADA} selfUserId={null} />);
    fireEvent.click(
      screen.getAllByRole('button', { name: "Go to comment by Ada on “on 'words', page 1”" })[0]!,
    );
    expect(state.go).toHaveBeenCalledWith('m1');
    fireEvent.click(screen.getByRole('button', { name: 'Reopen comment by Ada' }));
    expect(state.reopen).toHaveBeenCalledWith('m2');
  });

  it('says how to add one when there are none, and nothing of it to a reader', () => {
    const { unmount } = render(
      <PdfCommentsPanel panels={panels} threads={threads([])} commenter={ADA} selfUserId={null} />,
    );
    expect(screen.getByText(addHint())).toBeTruthy();
    unmount();
    render(
      <PdfCommentsPanel panels={panels} threads={threads([])} commenter={null} selfUserId={null} />,
    );
    expect(screen.queryByText(addHint())).toBeNull();
  });
});
