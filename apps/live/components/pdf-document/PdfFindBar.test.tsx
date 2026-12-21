// @vitest-environment jsdom
// docs/specs/035-pdf-documents/reading-surface.md "Find": the field, its count as a polite live region, Previous and
// Next, the four options, All results and Close; Enter and Shift+Enter step, Escape closes; the results listed by
// page with the bookmarks first, each going to its result.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PageName } from '@livedoc/pdf-documents';
import type { PdfFindResult } from '@/lib/pdf-document/pdf-find';
import { PDF_FIND_OPTIONS_OFF, type PdfFind } from '@/lib/pdf-document/usePdfFind';
import type { PdfReplace } from '@/lib/pdf-document/usePdfReplace';
import { PdfFindBar } from './PdfFindBar';
import { findGroups, PdfFindResults } from './PdfFindResults';

const snippet = { before: 'the ', match: 'fox', after: ' ran' };
const RESULTS: PdfFindResult[] = [
  { kind: 'bookmark', item: 0, target: null, snippet },
  { kind: 'text', page: 0, span: [4, 7], quads: [], snippet },
  { kind: 'text', page: 2, span: [4, 7], quads: [], snippet },
];

function fakeFind(over: Partial<PdfFind> = {}): PdfFind {
  return {
    open: true,
    replacing: false,
    focusNonce: 1,
    query: 'fox',
    options: PDF_FIND_OPTIONS_OFF,
    progress: { results: RESULTS, total: 3, searched: 3 },
    current: 1,
    listOpen: false,
    tints: new Map(),
    count: '2 of 3',
    actions: {},
    ask: vi.fn(),
    setOption: vi.fn(),
    step: vi.fn(),
    choose: vi.fn(),
    close: vi.fn(),
    setListOpen: vi.fn(),
    resume: vi.fn(),
    ...over,
  };
}

describe('the find field', () => {
  it('takes the query, steps by its keys and buttons, and says the count politely', () => {
    const find = fakeFind();
    render(<PdfFindBar find={find} onClosed={vi.fn()} />);
    const field = screen.getByRole('searchbox', { name: 'Find' });
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: 'dog' } });
    expect(find.ask).toHaveBeenCalledWith('dog');
    fireEvent.keyDown(field, { key: 'Enter' });
    fireEvent.keyDown(field, { key: 'Enter', shiftKey: true });
    fireEvent.keyDown(field, { key: 'a' });
    fireEvent.click(screen.getByRole('button', { name: 'Next result' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous result' }));
    expect(vi.mocked(find.step).mock.calls).toEqual([[1], [-1], [1], [-1]]);
    const count = screen.getByRole('status');
    expect(count.textContent).toBe('2 of 3');
    expect(count.getAttribute('aria-live')).toBe('polite');
  });

  it('shows the four options and sets one, and opens All results', () => {
    const find = fakeFind();
    render(<PdfFindBar find={find} onClosed={vi.fn()} />);
    const options = screen.getByRole('button', { name: 'Options' });
    expect(options.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(options);
    expect(options.getAttribute('aria-expanded')).toBe('true');
    const group = screen.getByRole('group', { name: 'Options' });
    expect(
      within(group)
        .getAllByRole('checkbox')
        .map((box) => box.parentElement!.textContent),
    ).toEqual([
      'Match case',
      'Whole words',
      'Include comments and marks’ text',
      'Include bookmarks',
    ]);
    fireEvent.click(within(group).getByRole('checkbox', { name: 'Whole words' }));
    expect(find.setOption).toHaveBeenCalledWith('wholeWords', true);
    fireEvent.click(screen.getByRole('button', { name: 'All results' }));
    expect(find.setListOpen).toHaveBeenCalledWith(true);
  });

  it('closes on Close and on Escape, handing the keys back', () => {
    const find = fakeFind({ progress: null, count: '' });
    const onClosed = vi.fn();
    render(<PdfFindBar find={find} onClosed={onClosed} />);
    expect(screen.getByRole('button', { name: 'Next result' })).toHaveProperty('disabled', true);
    fireEvent.keyDown(screen.getByRole('searchbox', { name: 'Find' }), { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Close find' }));
    expect(find.close).toHaveBeenCalledTimes(2);
    expect(onClosed).toHaveBeenCalledTimes(2);
  });
});

// editing-text.md "Find and replace": the second row, Replace with, Replace and Replace all; Match case and Whole
// words alone among the options.
// reading-surface.md "Find": scanned pages waiting to be recognised are said once a query is asked, with Recognise
// text where this person may recognise.
describe('the scans Find could not search', () => {
  it('says how many, with Recognise text, once a query is asked', () => {
    const recognise = vi.fn();
    const { rerender } = render(
      <PdfFindBar find={fakeFind()} scans={{ waiting: 12, recognise }} onClosed={vi.fn()} />,
    );
    expect(screen.getByText("12 pages are scans and weren't searched.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Recognise text' }));
    expect(recognise).toHaveBeenCalled();
    rerender(
      <PdfFindBar find={fakeFind()} scans={{ waiting: 1, recognise: null }} onClosed={vi.fn()} />,
    );
    expect(screen.getByText("1 page is a scan and wasn't searched.")).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Recognise text' })).toBeNull();
    rerender(
      <PdfFindBar
        find={fakeFind({ query: ' ' })}
        scans={{ waiting: 1, recognise }}
        onClosed={vi.fn()}
      />,
    );
    expect(screen.queryByText(/wasn't searched/)).toBeNull();
    rerender(<PdfFindBar find={fakeFind()} scans={{ waiting: 0, recognise }} onClosed={vi.fn()} />);
    expect(screen.queryByText(/searched/)).toBeNull();
  });
});

describe('the Replace row', () => {
  const BOX_RESULT = {
    kind: 'box',
    page: 0,
    box: {} as never,
    span: [0, 3],
    quads: [],
    snippet,
  } as PdfFindResult;
  const replaceOf = (over: Partial<PdfReplace> = {}): PdfReplace => ({
    replacement: 'cat',
    setReplacement: vi.fn(),
    busy: false,
    replace: vi.fn(async () => {}),
    replaceAll: vi.fn(async () => {}),
    ...over,
  });

  it('takes what replaces, and replaces by Enter, Replace and Replace all', () => {
    const replace = replaceOf();
    const find = fakeFind({
      replacing: true,
      progress: { results: [BOX_RESULT], total: 1, searched: 3 },
      current: 0,
      // Options as Find and replace keeps them: those it never set read as off.
      options: { matchCase: true } as PdfFind['options'],
    });
    render(<PdfFindBar find={find} replace={replace} onClosed={vi.fn()} />);
    expect(screen.getByRole('search', { name: 'Find and replace in this PDF' })).toBeTruthy();
    const field = screen.getByRole('textbox', { name: 'Replace with' });
    fireEvent.change(field, { target: { value: 'dog' } });
    expect(replace.setReplacement).toHaveBeenCalledWith('dog');
    fireEvent.keyDown(field, { key: 'Enter' });
    fireEvent.keyDown(field, { key: 'a' });
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }));
    expect(replace.replace).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: 'Replace all' }));
    expect(replace.replaceAll).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    expect(screen.getAllByRole('checkbox').map((box) => box.parentElement!.textContent)).toEqual([
      'Match case',
      'Whole words',
    ]);
  });

  it('offers Replace only on a box’s match, and neither while one runs or with no query', () => {
    const { rerender } = render(
      <PdfFindBar find={fakeFind({ replacing: true })} replace={replaceOf()} onClosed={vi.fn()} />,
    );
    const button = (name: string) =>
      screen.getByRole<HTMLButtonElement>('button', { name }).disabled;
    expect([button('Replace'), button('Replace all')]).toEqual([true, false]);
    rerender(
      <PdfFindBar
        find={fakeFind({ replacing: true, query: ' ', progress: null })}
        replace={replaceOf({ busy: true })}
        onClosed={vi.fn()}
      />,
    );
    expect([button('Replace'), button('Replace all')]).toEqual([true, true]);
    // No match current yet: Replace takes the first.
    rerender(
      <PdfFindBar
        find={fakeFind({
          replacing: true,
          current: null,
          progress: { results: [BOX_RESULT], total: 1, searched: 3 },
        })}
        replace={replaceOf()}
        onClosed={vi.fn()}
      />,
    );
    expect(button('Replace')).toBe(false);
  });

  it('shows no Replace row without one to show', () => {
    render(<PdfFindBar find={fakeFind({ replacing: true })} onClosed={vi.fn()} />);
    expect(screen.queryByRole('textbox', { name: 'Replace with' })).toBeNull();
  });
});

describe('All results', () => {
  const pages = [
    { name: PageName.ofObject(3), width: 1, height: 1, rotation: 0 as const, label: null },
    { name: PageName.ofObject(4), width: 1, height: 1, rotation: 0 as const, label: null },
    { name: PageName.ofObject(5), width: 1, height: 1, rotation: 0 as const, label: 'iii' },
  ];

  it('groups the bookmarks first, then each page by its label or number', () => {
    expect(findGroups(RESULTS, pages).map((group) => group.heading)).toEqual([
      'Bookmarks',
      'Page 1',
      'Page iii',
    ]);
    expect(findGroups([{ ...RESULTS[1]!, page: 9 } as PdfFindResult], pages)[0]!.heading).toBe(
      'Page 10',
    );
  });

  // scans.md "What recognition gives": a page read from its recognised words is headed so.
  it('heads a page read from its recognised words so', () => {
    expect(findGroups(RESULTS, pages, new Set([2])).map((group) => group.heading)).toEqual([
      'Bookmarks',
      'Page 1',
      'Page iii, recognised text',
    ]);
  });

  it('lists each result in its line, the current one marked, a press going to it', () => {
    const find = fakeFind({ listOpen: true });
    render(<PdfFindResults find={find} pages={pages} focusNonce={0} />);
    const page = screen.getByRole('region', { name: 'Page iii' });
    const result = within(page).getByRole('button', { name: 'the fox ran' });
    fireEvent.click(result);
    expect(find.choose).toHaveBeenCalledWith(2);
    const current = within(screen.getByRole('region', { name: 'Page 1' })).getByRole('button');
    expect(current.getAttribute('aria-current')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Close Find results' }));
    expect(find.setListOpen).toHaveBeenCalledWith(false);
  });

  it('says the count with no results', () => {
    render(
      <PdfFindResults
        find={fakeFind({ progress: null, count: 'No results' })}
        pages={pages}
        focusNonce={0}
      />,
    );
    expect(screen.getByText('No results')).toBeTruthy();
  });
});
