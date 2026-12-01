// @vitest-environment jsdom
// docs/specs/035-pdf-documents/comments.md "Anchors" (the draft's card level with the selection), "Threads" (the
// selected thread's card in the margin beside the page level with its mark, over the page's edge without room; out of
// view, hidden), "Keyboard and accessibility" (a card named by its anchor).
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OfficeCommenter } from '@/lib/office/review/office-commenter';
import type { PdfThreadsState } from '@/lib/pdf-document/usePdfThreads';
import type { PdfViewStore } from '@/lib/pdf-document/usePdfView';
import { cardLabel, marginPlace, PdfThreadMargin, PDF_MARGIN_GAP_PX } from './PdfThreadMargin';

const rect = (left: number, top: number, width: number, height: number) =>
  new DOMRect(left, top, width, height);

const ADA: OfficeCommenter = { key: 'k-ada', name: 'Ada', colour: '#123456', mayDeleteAny: false };
const THREAD = {
  mark: 'm1',
  resolved: false,
  comments: [
    { id: 'c1', text: 'Why?', at: 1, author: { key: 'k-ada', name: 'Ada', colour: '#123' } },
  ],
};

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
      threads: [THREAD],
      rows: [{ id: 'm1', label: 'on an area, page 1' }],
      draft: null,
      selected: null,
      names: new Map(),
      send: vi.fn(),
      cancel: vi.fn(),
      reply: vi.fn(),
      edit: vi.fn(),
      remove: vi.fn(),
      resolve: vi.fn(),
      react: vi.fn(),
      go: vi.fn(),
      step: vi.fn(),
      letGo: vi.fn(),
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

  it('draws nothing with no draft and no thread selected', () => {
    const { container } = draw(state({}), pagesWith(''));
    expect(container.querySelector('[data-pdf-thread-margin]')).toBeNull();
  });

  it('places the draft’s card level with the selection, Cancel dropping it and giving back the keys', () => {
    const pages = pagesWith('<svg><g data-pdf-text-selection="true"><polygon /></g></svg>');
    pages.querySelector('polygon')!.getBoundingClientRect = () => rect(20, 40, 100, 12);
    const threads = state({ draft: { page: 0, selection: { text: 'x', quads: [] } } });
    const onExit = vi.fn();
    const { container } = draw(threads, pages, onExit);
    flush();
    const margin = container.querySelector<HTMLElement>('[data-pdf-thread-margin]')!;
    expect(margin.className).not.toContain('invisible');
    expect(screen.getByRole('group', { name: 'New comment' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(threads.cancel).toHaveBeenCalled();
    expect(onExit).toHaveBeenCalled();
  });

  it('places the selected thread’s card by its mark and follows the pages as they move', () => {
    const pages = pagesWith('<svg><rect data-pdf-mark="m1" /></svg>');
    let top = 60;
    pages.querySelector('rect')!.getBoundingClientRect = () => rect(20, top, 40, 10);
    const threads = state({ selected: 'm1' });
    const { container } = draw(threads, pages);
    flush();
    const margin = container.querySelector<HTMLElement>('[data-pdf-thread-margin]')!;
    expect(screen.getByRole('group', { name: 'Comment by Ada on an area, page 1' })).toBeTruthy();
    expect(margin.style.top).toBe('60px');
    top = 90;
    act(() => listeners.forEach((l) => l()));
    flush();
    expect(margin.style.top).toBe('90px');
  });

  it('stays hidden while its mark is not drawn, and with no pages to read', () => {
    const { container } = draw(state({ selected: 'm1' }), pagesWith(''));
    flush();
    expect(container.querySelector('[data-pdf-thread-margin]')!.className).toContain('invisible');
    const none = draw(state({ selected: 'm1' }), null);
    expect(none.container.querySelector('[data-pdf-thread-margin]')!.className).toContain(
      'invisible',
    );
  });
});
