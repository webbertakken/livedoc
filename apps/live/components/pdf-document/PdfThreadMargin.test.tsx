// @vitest-environment jsdom
// docs/specs/035-pdf-documents/comments.md "Anchors" (the draft's card level with the selection), "Threads" (every
// open thread's card in the margin beside the page level with its mark, stacked where they would overlap, the selected
// one level with its mark; over the page's edge without room; out of view, hidden), "Keyboard and accessibility" (a
// card named by its anchor), "In the file" (a file's comments kept as written; a thread only the file holds never
// resolved in its card, a reply offered).
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OfficeCommenter } from '@/lib/office/review/office-commenter';
import type { PdfThreadsState } from '@/lib/pdf-document/usePdfThreads';
import type { PdfViewStore } from '@/lib/pdf-document/usePdfView';
import { cardLabel, marginPlace, PdfThreadMargin, PDF_MARGIN_GAP_PX } from './PdfThreadMargin';

const rect = (left: number, top: number, width: number, height: number) =>
  new DOMRect(left, top, width, height);

const ADA: OfficeCommenter = { key: 'k-ada', name: 'Ada', colour: '#123456', mayDeleteAny: false };
const threadOn = (mark: string, resolved = false) => ({
  mark,
  resolved,
  comments: [
    { id: `c-${mark}`, text: 'Why?', at: 1, author: { key: 'k-ada', name: 'Ada', colour: '#123' } },
  ],
  states: [],
});

describe('marginPlace', () => {
  const host = rect(0, 100, 1000, 600);
  it('sets the card beside the page, level with its anchor', () => {
    expect(marginPlace(host, rect(100, 300, 50, 10), rect(80, 120, 500, 800))).toEqual({
      left: 580 + PDF_MARGIN_GAP_PX,
      top: 200,
    });
  });
  it('lays it over the page’s right edge where the window has no room', () => {
    expect(marginPlace(host, rect(100, 300, 50, 10), rect(80, 120, 900, 800))).toEqual({
      left: 1000 - 280 - PDF_MARGIN_GAP_PX,
      top: 200,
    });
    expect(marginPlace(rect(0, 0, 200, 600), rect(10, 50, 50, 10), null)!.left).toBe(0);
  });
  it('hides it while its anchor is out of view', () => {
    expect(marginPlace(host, rect(100, 20, 50, 10), null)).toBeNull();
    expect(marginPlace(host, rect(100, 900, 50, 10), null)).toBeNull();
  });
});

describe('cardLabel', () => {
  it('names a card by its first author and its anchor', () => {
    expect(cardLabel('Ada', 'on an area, page 2')).toBe('Comment by Ada on an area, page 2');
    expect(cardLabel(undefined, undefined)).toBe('Comment by someone');
  });
});

describe('PdfThreadMargin', () => {
  let listeners: (() => void)[] = [];
  let frames: (() => void)[] = [];
  // The frames asked for, run now: the pages drawn, the margin measured.
  const flush = () =>
    act(() => {
      while (frames.length > 0) frames.shift()!();
    });
  const view = {
    subscribe: (listener: () => void) => {
      listeners.push(listener);
      return () => (listeners = listeners.filter((l) => l !== listener));
    },
  } as unknown as PdfViewStore;
  beforeEach(() => {
    listeners = [];
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (run: () => void) => frames.push(run));
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  function pagesWith(markup: string) {
    const pages = document.createElement('div');
    pages.innerHTML = `<div data-pdf-page="1">${markup}</div>`;
    pages.querySelector<HTMLElement>('[data-pdf-page]')!.getBoundingClientRect = () =>
      rect(0, 0, 300, 800);
    return pages;
  }

  const state = (over: Partial<PdfThreadsState>): PdfThreadsState =>
    ({
      threads: [],
      rows: [
        { id: 'm1', label: 'on an area, page 1' },
        { id: 'm2', label: 'on an area, page 1' },
      ],
      draft: null,
      selected: null,
      names: new Map(),
      send: vi.fn(),
      cancel: vi.fn(),
      reply: vi.fn(),
      edit: vi.fn(),
      remove: vi.fn(),
      resolve: vi.fn(),
      setState: vi.fn(),
      react: vi.fn(),
      go: vi.fn(),
      step: vi.fn(),
      letGo: vi.fn(),
      select: vi.fn(),
      ...over,
    }) as unknown as PdfThreadsState;

  function draw(threads: PdfThreadsState, pages: HTMLElement | null, onExit = vi.fn()) {
    // The pages' column, the margin's host: at the window's corner, 1000 by 600.
    const host = document.body.appendChild(document.createElement('div'));
    host.getBoundingClientRect = () => rect(0, 0, 1000, 600);
    return render(
      <PdfThreadMargin
        threads={threads}
        commenter={ADA}
        selfUserId={null}
        pages={pages}
        view={view}
        onExit={onExit}
      />,
      { container: host },
    );
  }

  // Each mark drawn at its top, read as it is now; every card 40 px tall.
  function pagesWithMarks(tops: Record<string, number>) {
    const pages = pagesWith(
      `<svg>${Object.keys(tops)
        .map((id) => `<rect data-pdf-mark-control="${id}" />`)
        .join('')}</svg>`,
    );
    for (const id of Object.keys(tops))
      pages.querySelector(`[data-pdf-mark-control="${id}"]`)!.getBoundingClientRect = () =>
        rect(20, tops[id]!, 40, 10);
    return pages;
  }
  const cardTop = (container: HTMLElement, id: string) =>
    container.querySelector<HTMLElement>(`[data-pdf-thread-card="${id}"]`)!;
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get: () => 40,
    });
  });

  it('draws nothing with no draft and no open thread', () => {
    const { container } = draw(state({ threads: [threadOn('m1', true)] }), pagesWith(''));
    expect(container.querySelector('[data-pdf-thread-margin]')).toBeNull();
  });

  it('places the draft’s card level with the selection, Cancel dropping it and giving back the keys', () => {
    const pages = pagesWith('<svg><g data-pdf-text-selection="true"><polygon /></g></svg>');
    pages.querySelector('polygon')!.getBoundingClientRect = () => rect(20, 40, 100, 12);
    const threads = state({ threads: [], draft: { page: 0, selection: { text: 'x', quads: [] } } });
    const onExit = vi.fn();
    const { container } = draw(threads, pages, onExit);
    flush();
    flush();
    expect(cardTop(container, 'draft').style.top).toBe('40px');
    expect(cardTop(container, 'draft').className).not.toContain('invisible');
    expect(screen.getByRole('group', { name: 'New comment' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(threads.cancel).toHaveBeenCalled();
    expect(onExit).toHaveBeenCalled();
  });

  it('places every open thread by its mark, stacked 8 px apart, and follows the pages as they move', () => {
    const tops = { m1: 60, m2: 70 };
    const pages = pagesWithMarks(tops);
    const threads = state({ threads: [threadOn('m1'), threadOn('m2'), threadOn('m3', true)] });
    const { container } = draw(threads, pages);
    flush();
    expect(cardTop(container, 'm1').style.top).toBe('60px');
    expect(cardTop(container, 'm2').style.top).toBe('108px');
    expect(container.querySelector('[data-pdf-thread-card="m3"]')).toBeNull();
    expect(
      screen.getAllByRole('group', { name: 'Comment by Ada on an area, page 1' }),
    ).toHaveLength(2);
    tops.m1 = 90;
    tops.m2 = 300;
    act(() => listeners.forEach((l) => l()));
    flush();
    expect(cardTop(container, 'm1').style.top).toBe('90px');
    expect(cardTop(container, 'm2').style.top).toBe('300px');
  });

  // performance.md "Layout shift while opening": the column moves nothing in sight while it finds its place.
  it('keeps the column out of sight until a card has its place beside the pages', () => {
    const undrawn = draw(state({ threads: [threadOn('m1')] }), pagesWith(''));
    flush();
    const waiting = undrawn.container.querySelector<HTMLElement>('[data-pdf-thread-margin]')!;
    expect(waiting.className).toContain('invisible');
    undrawn.unmount();
    const { container } = draw(state({ threads: [threadOn('m1')] }), pagesWithMarks({ m1: 60 }));
    const column = container.querySelector<HTMLElement>('[data-pdf-thread-margin]')!;
    expect(column.className).toContain('invisible');
    flush();
    expect(column.className).not.toContain('invisible');
  });

  it('raises the selected thread level with its mark, the one above making room; a press selects', () => {
    const pages = pagesWithMarks({ m1: 60, m2: 70 });
    const threads = state({ threads: [threadOn('m1'), threadOn('m2')], selected: 'm2' });
    const { container } = draw(threads, pages);
    flush();
    expect(cardTop(container, 'm2').style.top).toBe('70px');
    expect(cardTop(container, 'm1').style.top).toBe('22px');
    fireEvent.click(screen.getAllByRole('group', { name: /^Comment by Ada/ })[0]!);
    expect(threads.select).toHaveBeenCalledWith('m1');
  });

  it('hides a card whose mark is not drawn, and every card with no pages to read', () => {
    const { container } = draw(state({ threads: [threadOn('m1')] }), pagesWith(''));
    flush();
    expect(cardTop(container, 'm1').className).toContain('invisible');
    const none = draw(state({ threads: [threadOn('m1')] }), null);
    expect(cardTop(none.container, 'm1').className).toContain('invisible');
  });

  // A PDF opened with threads already in it: the threads are read before the pages draw their marks, and nothing
  // scrolls; the card stands level with its mark once it is drawn.
  it('places a card once its mark is drawn after the threads came', async () => {
    const pages = pagesWith('<svg></svg>');
    const { container } = draw(state({ threads: [threadOn('m1')] }), pages);
    flush();
    expect(cardTop(container, 'm1').className).toContain('invisible');
    const control = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    control.setAttribute('data-pdf-mark-control', 'm1');
    control.getBoundingClientRect = () => rect(20, 90, 40, 10);
    pages.querySelector('svg')!.appendChild(control);
    await act(() => Promise.resolve());
    flush();
    expect(cardTop(container, 'm1').className).not.toContain('invisible');
    expect(cardTop(container, 'm1').style.top).toBe('90px');
  });

  describe("the file's own comments", () => {
    const kim = (id: string) => ({
      id,
      text: `${id} words`,
      at: 1,
      author: { name: 'Kim', colour: '#6b7280', fromFile: true as const },
    });
    const card = () => screen.getByRole('group', { name: /^Comment by Kim/ });

    it('keeps them as written, and offers a reply but no Resolve on a thread only the file holds', () => {
      const threads = state({
        threads: [{ mark: 'm1', resolved: false, comments: [kim('m1'), kim('r1')], states: [] }],
        selected: 'm1',
      });
      draw(threads, pagesWithMarks({ m1: 60 }));
      flush();
      expect(card().getAttribute('aria-keyshortcuts')).toBe('R J K U');
      expect(screen.queryByRole('button', { name: /resolve/i })).toBeNull();
      expect(screen.queryByRole('button', { name: 'State' })).toBeNull();
      expect(screen.queryByRole('button', { name: /delete/i })).toBeNull();
      expect(screen.queryByRole('button', { name: /edit/i })).toBeNull();
      expect(screen.queryByRole('button', { name: /react/i })).toBeNull();
      expect(screen.getAllByText('From the file')).toHaveLength(2);
      expect(screen.getByRole('textbox', { name: 'Add a comment' })).toBeTruthy();
    });

    it("offers Resolve once LiveDoc holds a comment in it, the file's still kept as written", () => {
      const own = threadOn('m1').comments[0]!;
      const threads = state({
        threads: [{ mark: 'm1', resolved: false, comments: [kim('m1'), own], states: [] }],
      });
      draw(threads, pagesWithMarks({ m1: 60 }));
      flush();
      expect(screen.getByRole('button', { name: /resolve/i })).toBeTruthy();
      expect(screen.getAllByRole('button', { name: /delete/i })).toHaveLength(1);
      expect(screen.getAllByRole('button', { name: /edit/i })).toHaveLength(1);
      expect(screen.getAllByRole('button', { name: /react/i })).toHaveLength(1);
    });
  });

  // comments.md "Threads": Review state, a chip and the State menu beside Resolve.
  it('shows a thread’s latest state and gives one from its State menu', () => {
    const threads = state({
      threads: [
        {
          ...threadOn('m1'),
          states: [{ id: 's1', state: 'Rejected', at: 2, by: { name: 'Bo', key: 'k-bo' } }],
        },
      ],
    });
    draw(threads, pagesWithMarks({ m1: 60 }));
    flush();
    expect(document.querySelector('[data-pdf-thread-state="Rejected"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'State' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Cancelled' }));
    expect(threads.setState).toHaveBeenCalledWith('m1', 'Cancelled');
    expect(threads.select).not.toHaveBeenCalled();
  });
});
