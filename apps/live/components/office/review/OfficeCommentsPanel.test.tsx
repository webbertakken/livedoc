// @vitest-environment jsdom
// docs/specs/034-text-documents/review.md "The comments panel"; review-surfaces.md "The comments panel": the filters,
// the rows (quote, first comment, replies, resolved with Reopen), the empty states, the count, the keys and the press.
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Comment } from '@livedoc/document';
import { ReviewFilters, type ReviewThreadRow } from '@/lib/office/review/comment-filters';
import { ReviewRefine } from '@/lib/office/review/comment-refine';
import { OfficeCommentsPanel } from './OfficeCommentsPanel';
import { goLabel } from './OfficeCommentsPanelRow';

afterEach(cleanup);

const comment = (id: string, authorId: string | undefined, authorName: string): Comment => ({
  id,
  text: `${authorName} says ${id}`,
  createdAt: Date.now(),
  authorName,
  authorColor: '#0284c7',
  ...(authorId ? { authorId } : {}),
});

const ROWS: ReviewThreadRow[] = [
  {
    id: 'a',
    label: 'quarterly results',
    deleted: false,
    resolved: false,
    group: 't.0',
    comments: [comment('1', 'me', 'Ada'), comment('2', 'ben', 'Ben')],
  },
  {
    id: 'b',
    label: 'old words',
    deleted: true,
    resolved: true,
    group: 't.b',
    comments: [comment('3', 'ben', 'Ben')],
  },
];

function panel(
  extra: Partial<Parameters<typeof OfficeCommentsPanel>[0]> = {},
  rows: readonly ReviewThreadRow[] = ROWS,
) {
  const onGo = vi.fn();
  const onReopen = vi.fn();
  function Host() {
    const [filters, setFilters] = useState(ReviewFilters.initial);
    return (
      <OfficeCommentsPanel
        rows={rows}
        groups={[
          { id: 't.0', label: 'One' },
          { id: 't.b', label: 'Two' },
        ]}
        self={{ key: 'me', userId: null }}
        canComment
        filters={filters}
        onFilters={setFilters}
        onGo={onGo}
        onReopen={onReopen}
        addHint="Select some text and press ⌘⌥M to comment."
        {...extra}
      />
    );
  }
  render(<Host />);
  return { onGo, onReopen };
}

const goButtons = () => screen.getAllByRole('button', { name: /^Go to comment/ });

describe('OfficeCommentsPanel', () => {
  it('lists every thread with its quote, first comment, replies and resolved state', () => {
    panel();
    expect(goButtons().map((b) => b.getAttribute('aria-label'))).toEqual([
      'Go to comment by Ada on “quarterly results”',
      'Go to comment by Ben on “old words”',
    ]);
    expect(screen.getByText('quarterly results')).toBeTruthy();
    expect(screen.getByText('Ada says 1')).toBeTruthy();
    expect(screen.queryByText('Ben says 2')).toBeNull();
    expect(screen.getByText('1 reply')).toBeTruthy();
    expect(screen.getByText('Original content deleted')).toBeTruthy();
    expect(screen.getByText('Resolved', { selector: 'span' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('2 comments');
  });

  it('narrows by whose, which and the tab', () => {
    panel();
    fireEvent.change(screen.getByLabelText('Which comments'), { target: { value: 'open' } });
    expect(goButtons()).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Which comments'), { target: { value: 'all' } });
    fireEvent.change(screen.getByLabelText('Which tab'), { target: { value: 't.b' } });
    expect(goButtons()[0]!.getAttribute('aria-label')).toContain('old words');
    fireEvent.change(screen.getByLabelText('Which tab'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Whose comments'), { target: { value: 'for-you' } });
    expect(goButtons()).toHaveLength(1);
    expect(screen.getByRole('status').textContent).toBe('1 comment');
  });

  // docs/specs/029-sheets/review.md "In the grid", D653: a spreadsheet names its own filter and deleted line.
  it('takes the kind’s words for its filter and a deleted anchor', () => {
    panel({
      deletedLine: 'The cell this comment was on was deleted',
      groupWords: { which: 'Which sheet', all: 'All sheets' },
    });
    expect(screen.getByText('The cell this comment was on was deleted')).toBeTruthy();
    const which = screen.getByLabelText('Which sheet');
    expect(within(which).getByRole('option', { name: 'All sheets' })).toBeTruthy();
  });

  it('offers the tab list only with more than one tab', () => {
    panel({ groups: [{ id: 't.0', label: 'One' }] });
    expect(screen.queryByLabelText('Which tab')).toBeNull();
  });

  it('reads a filter naming a tab that went as every tab', () => {
    panel({ filters: { ...ReviewFilters.initial, group: 't.gone' } });
    expect(goButtons()).toHaveLength(2);
  });

  it('goes to a thread when its row is pressed', () => {
    const { onGo } = panel();
    fireEvent.click(goButtons()[1]!);
    expect(onGo).toHaveBeenCalledWith('b');
  });

  it('reopens a resolved thread for whoever may comment, and never for a reader', () => {
    const { onReopen } = panel();
    fireEvent.click(screen.getByRole('button', { name: 'Reopen comment by Ben' }));
    expect(onReopen).toHaveBeenCalledWith('b');
    cleanup();
    panel({ canComment: false });
    expect(screen.queryByRole('button', { name: /Reopen/ })).toBeNull();
  });

  // 035-pdf-documents/comments.md "In the file": a thread only its file holds is never resolved or reopened here.
  it('offers no Reopen on a thread only its file holds', () => {
    panel({}, [{ ...ROWS[1]!, onlyInFile: true }]);
    expect(goButtons()).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Reopen/ })).toBeNull();
  });

  it('moves between rows with Up, Down, Home and End', () => {
    panel();
    const [first, second] = goButtons();
    first!.focus();
    fireEvent.keyDown(first!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(second!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(second!, { key: 'Home' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first!, { key: 'End' });
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(second!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(first);
  });

  it('says there are none yet, with the hint for whoever may comment', () => {
    panel({}, []);
    const list = screen.getByText('No comments yet').parentElement!;
    expect(within(list).getByText('Select some text and press ⌘⌥M to comment.')).toBeTruthy();
    cleanup();
    panel({ canComment: false }, []);
    expect(screen.queryByText(/press ⌘⌥M/)).toBeNull();
  });

  it('says none match when the filters let none through', () => {
    panel({ filters: { ...ReviewFilters.initial, who: 'for-you', state: 'resolved' } });
    expect(screen.getByText('No comments match')).toBeTruthy();
  });

  // review.md "Assigning": a row leads with whom its thread is assigned to.
  it('leads an assigned thread’s row with its assignee, you for the reader', () => {
    const priya = { userId: 'u-priya', name: 'Priya Kaur', handle: 'priya-kaur' };
    panel({}, [{ ...ROWS[0]!, assignee: priya }]);
    expect(screen.getByText('Assigned to Priya Kaur')).toBeTruthy();
    cleanup();
    panel({ self: { key: 'me', userId: 'u-priya' } }, [{ ...ROWS[0]!, assignee: priya }]);
    expect(screen.getByText('Assigned to you')).toBeTruthy();
  });

  it('marks a file’s comment', () => {
    panel({}, [{ ...ROWS[0]!, comments: [comment('9', undefined, 'Cy')] }]);
    expect(screen.queryByText('From the file')).toBeNull();
    cleanup();
    panel({ noteOf: () => 'From the file' }, [
      { ...ROWS[0]!, comments: [comment('9', undefined, 'Cy')] },
    ]);
    expect(screen.getByText('From the file')).toBeTruthy();
  });
});

// review.md "Suggestion cards", In the comments panel: a suggestion's row names who made it.
describe('OfficeCommentsPanel, a suggestion’s row', () => {
  it('names the suggestion and its maker, with its replies counted', () => {
    const row: ReviewThreadRow = {
      id: 'suggestion:s1',
      label: '',
      deleted: false,
      resolved: false,
      group: 't.0',
      kind: 'suggestion',
      comments: [
        { ...comment('suggestion:s1', 'ben', 'Ben'), text: 'Add: “quick”' },
        comment('r1', 'me', 'Ada'),
      ],
    };
    const { onGo } = panel({}, [row]);
    fireEvent.click(screen.getByRole('button', { name: 'Go to suggestion by Ben' }));
    expect(onGo).toHaveBeenCalledWith('suggestion:s1');
    expect(screen.getByText('Add: “quick”')).toBeTruthy();
    expect(screen.getByText('1 reply')).toBeTruthy();
  });
});

// 035-pdf-documents/comments.md "The comments panel": a kind that turns the refining on gets the search, the filters,
// the sorts and Expand all; a row's reply count opens its replies; a kind that does not keeps the panel as it was.
describe('OfficeCommentsPanel, refined', () => {
  const PLACED: ReviewThreadRow[] = [
    { ...ROWS[0]!, id: 'p1', place: 1, anchorKind: 'Note', colour: 'Red' },
    {
      ...ROWS[0]!,
      id: 'p2',
      label: 'later words',
      place: 3,
      anchorKind: 'Highlight',
      colour: 'Yellow',
      comments: [comment('5', 'ben', 'Ben')],
    },
  ];

  function refined(rows: readonly ReviewThreadRow[] = PLACED) {
    const onClearAll = vi.fn();
    function Host() {
      const [filters, setFilters] = useState(ReviewFilters.initial);
      const [refine, setRefine] = useState(ReviewRefine.initial);
      return (
        <OfficeCommentsPanel
          rows={rows}
          groups={[]}
          self={{ key: 'me', userId: null }}
          canComment
          filters={filters}
          onFilters={setFilters}
          onGo={vi.fn()}
          onReopen={vi.fn()}
          addHint=""
          refine={{
            value: refine,
            onChange: setRefine,
            pageCount: 4,
            clearKeys: { shown: '⌘8', aria: 'Meta+8' },
            onClearAll,
          }}
        />
      );
    }
    render(<Host />);
    return { onClearAll };
  }

  it('offers none of it where the kind does not turn it on', () => {
    panel();
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /Expand all/ })).toBeNull();
    expect(screen.getByText('1 reply').tagName).toBe('P');
  });

  it('searches, filters by kind and sorts, saying how many it shows of how many', () => {
    refined();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search comments' }), {
      target: { value: 'says 5' },
    });
    expect(goButtons().map((b) => b.getAttribute('aria-label'))).toEqual([
      'Go to comment by Ben on “later words”',
    ]);
    expect(screen.getByText('1 of 2 comments')).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }));
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'Note' } });
    expect(goButtons()).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: '' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Sort comments by' }), {
      target: { value: 'kind' },
    });
    expect(goButtons()[0]!.getAttribute('aria-label')).toContain('later words');
  });

  it('shows the count for whose and which alone, with Clear all', () => {
    const { onClearAll } = refined();
    fireEvent.change(screen.getByLabelText('Which comments'), { target: { value: 'resolved' } });
    expect(screen.getByText('0 of 2 comments')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(onClearAll).toHaveBeenCalled();
  });

  it('opens one thread’s replies by its count, and every thread’s by Expand all', () => {
    refined();
    const count = screen.getByRole('button', { name: '1 reply' });
    expect(count.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Ben says 2')).toBeNull();
    fireEvent.click(count);
    expect(count.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('list', { name: 'Replies' }).textContent).toContain('Ben says 2');
    expect(screen.getByRole('button', { name: 'Collapse all' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
    expect(screen.queryByText('Ben says 2')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
    expect(screen.getByText('Ben says 2')).toBeTruthy();
    fireEvent.click(count);
    expect(screen.queryByText('Ben says 2')).toBeNull();
  });

  it('offers no Expand all where no thread has a reply', () => {
    refined([PLACED[1]!]);
    expect(screen.queryByRole('button', { name: /Expand all/ })).toBeNull();
  });
});

// 035-pdf-documents/comments.md "Threads" and "The comments panel": a PDF offers Unread, Ticked and Marks without
// comments; a row carries its reader's unread dot and tick; a mark without comments is named by its kind and anchor.
describe('OfficeCommentsPanel, a reader’s states', () => {
  const READ: ReviewThreadRow[] = [
    { ...ROWS[0]!, id: 'u', unread: true },
    { ...ROWS[0]!, id: 't', label: 'ticked words', ticked: true },
    {
      id: 'm',
      label: 'on an area, page 2',
      deleted: false,
      resolved: false,
      group: 't.0',
      comments: [],
      bare: true,
      anchorKind: 'Rectangle',
    },
  ];
  const STATES = ['all', 'open', 'resolved', 'unread', 'ticked', 'bare'] as const;

  it('offers only the three choices where the kind keeps no reading', () => {
    panel();
    const which = screen.getByLabelText('Which comments');
    expect(
      within(which)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['All', 'Open', 'Resolved']);
  });

  it('marks an unread and a ticked row, and keeps marks without comments out of All', () => {
    panel({ states: STATES }, READ);
    expect(goButtons()).toHaveLength(2);
    const [unread, ticked] = screen.getAllByRole('listitem');
    expect(within(unread!).getByText('Unread')).toBeTruthy();
    expect(within(ticked!).getByText('Ticked')).toBeTruthy();
    expect(within(unread!).queryByText('Ticked')).toBeNull();
  });

  it('lists the unread, the ticked, and the marks without comments by their own choices', () => {
    panel({ states: STATES }, READ);
    const which = screen.getByLabelText('Which comments');
    fireEvent.change(which, { target: { value: 'unread' } });
    expect(goButtons().map((b) => b.getAttribute('aria-label'))).toEqual([
      'Go to comment by Ada on “quarterly results”',
    ]);
    fireEvent.change(which, { target: { value: 'ticked' } });
    expect(goButtons()[0]!.getAttribute('aria-label')).toContain('ticked words');
    fireEvent.change(which, { target: { value: 'bare' } });
    expect(screen.getByRole('button', { name: 'Go to Rectangle on an area, page 2' })).toBeTruthy();
    expect(screen.getByText('Rectangle on an area, page 2')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('1 mark');
  });
});

describe('goLabel', () => {
  it('names a mark without comments by its label alone where its kind is unknown', () => {
    expect(
      goLabel({
        id: 'x',
        label: '',
        deleted: false,
        resolved: false,
        group: '',
        comments: [],
        bare: true,
      }),
    ).toBe('Go to mark');
  });
});

// comments.md "The comments panel": the count and the filters' choices read the threads, or under Marks without
// comments, those marks; a mark without comments never counts as a comment.
describe('OfficeCommentsPanel, refined, with marks without comments', () => {
  it('counts threads alone under All, and marks under Marks without comments', () => {
    function Host() {
      const [filters, setFilters] = useState(ReviewFilters.initial);
      const [refine, setRefine] = useState(ReviewRefine.initial);
      return (
        <OfficeCommentsPanel
          rows={[
            { ...ROWS[0]!, anchorKind: 'Note' },
            { ...ROWS[0]!, id: 'b', comments: [], bare: true, anchorKind: 'Rectangle' },
          ]}
          groups={[]}
          self={{ key: 'me', userId: null }}
          canComment
          filters={filters}
          onFilters={setFilters}
          onGo={vi.fn()}
          onReopen={vi.fn()}
          addHint=""
          states={['all', 'bare']}
          refine={{
            value: refine,
            onChange: setRefine,
            pageCount: 1,
            clearKeys: { shown: '⌘8', aria: 'Meta+8' },
            onClearAll: vi.fn(),
          }}
        />
      );
    }
    render(<Host />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nothing' } });
    expect(screen.getByText('0 of 1 comment')).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Which comments'), { target: { value: 'bare' } });
    expect(screen.getByText('1 of 1 mark')).toBeTruthy();
  });
});
