// @vitest-environment jsdom
// docs/specs/035-pdf-documents/comments.md "The comments panel": the search; Filters opening Author, Kind, Colour and
// Pages, each shown where it has a choice; the count with Clear all where something narrows; the sort; Expand all.
import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ReviewRefine } from '@/lib/office/review/comment-refine';
import { filtersInForce, OfficeCommentsRefine, pageOf } from './OfficeCommentsRefine';

afterEach(cleanup);

const TWO = [
  { id: 'a', label: 'A' },
  { id: 'b', label: 'B' },
];

function show(
  over: Partial<Parameters<typeof OfficeCommentsRefine>[0]> = {},
  start: ReviewRefine = ReviewRefine.initial,
) {
  const seen = vi.fn();
  function Host() {
    const [refine, setRefine] = useState(start);
    return (
      <OfficeCommentsRefine
        refine={refine}
        onRefine={(next) => {
          seen(next);
          setRefine(next);
        }}
        authors={TWO}
        kinds={TWO}
        colours={TWO}
        pageCount={5}
        count={null}
        clearKeys={{ shown: '⌘8', aria: 'Meta+8' }}
        onClearAll={vi.fn()}
        expand={null}
        {...over}
      />
    );
  }
  render(<Host />);
  return seen;
}

const filtersButton = () => screen.getByRole('button', { name: /^Filters/ });

describe('OfficeCommentsRefine', () => {
  it('keeps the filters closed until Filters opens them', () => {
    show();
    expect(filtersButton().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByLabelText('Author')).toBeNull();
    fireEvent.click(filtersButton());
    expect(filtersButton().getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('group', { name: 'Filters' })).toBeTruthy();
  });

  it('sets each filter and the page range, and names how many are in force', () => {
    const seen = show();
    fireEvent.click(filtersButton());
    fireEvent.change(screen.getByLabelText('Author'), { target: { value: 'b' } });
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'a' } });
    fireEvent.change(screen.getByLabelText('Colour'), { target: { value: 'a' } });
    fireEvent.change(screen.getByLabelText('From page'), { target: { value: '9' } });
    fireEvent.change(screen.getByLabelText('To page'), { target: { value: '0' } });
    expect(seen).toHaveBeenLastCalledWith({
      ...ReviewRefine.initial,
      author: 'b',
      kind: 'a',
      colour: 'a',
      from: 5,
      to: 1,
    });
    expect(filtersButton().textContent).toBe('Filters (4)');
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: '' } });
    expect(seen).toHaveBeenLastCalledWith(expect.objectContaining({ kind: null }));
  });

  it('hides a filter with nothing to choose, and the pages of a one-page PDF', () => {
    show({ authors: [TWO[0]!], kinds: [], pageCount: 1 });
    fireEvent.click(filtersButton());
    expect(screen.queryByLabelText('Author')).toBeNull();
    expect(screen.queryByLabelText('Kind')).toBeNull();
    expect(screen.getByLabelText('Colour')).toBeTruthy();
    expect(screen.queryByLabelText('From page')).toBeNull();
  });

  it('keeps a filter in force shown though its choice has gone', () => {
    show({ authors: [] }, { ...ReviewRefine.initial, author: 'gone' });
    fireEvent.click(filtersButton());
    expect(screen.getByLabelText('Author')).toBeTruthy();
  });

  it('searches and sorts', () => {
    const seen = show();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search comments' }), {
      target: { value: 'why' },
    });
    expect(seen).toHaveBeenLastCalledWith({ ...ReviewRefine.initial, search: 'why' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Sort comments by' }), {
      target: { value: 'date' },
    });
    expect(seen).toHaveBeenLastCalledWith({ ...ReviewRefine.initial, search: 'why', sort: 'date' });
  });

  it('shows the count and Clear all only where something narrows', () => {
    const onClearAll = vi.fn();
    show({ count: '1 of 3 comments', onClearAll });
    expect(screen.getByText('1 of 3 comments')).toBeTruthy();
    const clear = screen.getByRole('button', { name: 'Clear all' });
    expect(clear.getAttribute('aria-keyshortcuts')).toBe('Meta+8');
    fireEvent.click(clear);
    expect(onClearAll).toHaveBeenCalled();
    cleanup();
    show();
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull();
  });

  it('offers Expand all, then Collapse all', () => {
    const toggle = vi.fn();
    show({ expand: { allOpen: false, toggle } });
    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
    expect(toggle).toHaveBeenCalled();
    cleanup();
    show({ expand: { allOpen: true, toggle } });
    expect(screen.getByRole('button', { name: 'Collapse all' })).toBeTruthy();
  });
});

describe('filtersInForce', () => {
  it('counts Author, Kind, Colour and Pages once', () => {
    expect(filtersInForce(ReviewRefine.initial)).toBe(0);
    expect(
      filtersInForce({ ...ReviewRefine.initial, search: 'x', from: 1, to: 2, author: 'a' }),
    ).toBe(2);
  });
});

describe('pageOf', () => {
  it('reads blank as open-ended and holds a page within the PDF', () => {
    expect(pageOf('', 5)).toBeNull();
    expect(pageOf('3', 5)).toBe(3);
    expect(pageOf('0', 5)).toBe(1);
    expect(pageOf('12', 5)).toBe(5);
  });
});
