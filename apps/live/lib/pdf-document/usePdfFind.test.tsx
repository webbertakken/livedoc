// @vitest-environment jsdom
// docs/specs/035-pdf-documents/reading-surface.md "Find": Find opens the field; a query is searched once it rests,
// a newer one stopping the one before; the first result is current and gone to; Next and Previous step round the
// ends; a result is gone to as a jump, its match two lines below the view's top, a bookmark followed; the count; the
// tints; Escape's close takes them away; counted and logged.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PageName,
  PageText,
  PDF_FIND_SETTLE_MS,
  type FileMark,
  type PageInfo,
  type PageMatrix,
  type BoxText,
  type TextBox,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import type { PdfFindResult } from './pdf-find';
import { FIND, FIND_AND_REPLACE } from './pdf-menus';
import type { PdfReplaceSource } from './pdf-replace';
import { FIND_NEXT, FIND_PREVIOUS } from './pdf-shortcuts';
import { pdfFindCount, resumedAt, usePdfFind } from './usePdfFind';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const UPRIGHT: PageMatrix = [1, 0, 0, -1, 0, 792];
const PAGES: PageInfo[] = [3, 5].map((n) => ({
  name: PageName.ofObject(n),
  width: 612,
  height: 792,
  rotation: 0,
  label: null,
}));
// "fox" on both pages, on a line 8 points tall from 400 up.
const textOf = (text: string) =>
  PageText.of(
    [...text].map((c) => c.codePointAt(0)!),
    [...text].flatMap((_, at) => [at * 6, 400, at * 6 + 6, 408]),
  );
const TEXTS = ['a fox', 'fox b'];

function find() {
  const jump = vi.fn();
  const follow = vi.fn();
  const engine = {
    pageText: vi.fn(async (index: number) => textOf(TEXTS[index]!)),
    fileMarks: vi.fn(async (): Promise<readonly FileMark[]> => []),
    outline: vi.fn(async () => ({
      items: [{ title: 'fox', depth: 0, target: null }],
      cut: false,
    })),
    pageMatrix: vi.fn(async (): Promise<PageMatrix | null> => UPRIGHT),
  };
  const hook = renderHook(() => usePdfFind({ engine, pages: PAGES, turns: 0, jump, follow }));
  return { hook, jump, follow, engine };
}

// Lets the query rest and the search run to its end.
const settle = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(PDF_FIND_SETTLE_MS);
  });

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('finding in a PDF', () => {
  it('opens on Find and searches a query once it rests, going to the first result', async () => {
    const { hook, jump } = find();
    expect(hook.result.current.open).toBe(false);
    act(() => hook.result.current.actions[FIND]!.run());
    expect(hook.result.current.open).toBe(true);
    expect(hook.result.current.focusNonce).toBe(1);
    act(() => hook.result.current.ask('fox'));
    await settle();
    expect(track).toHaveBeenCalledWith('Pdf', 'Searched', 'Find');
    expect(debugLog).toHaveBeenCalledWith('[pdf] find-searched pages=2 results=2');
    expect(hook.result.current.count).toBe('1 of 2');
    expect(hook.result.current.current).toBe(0);
    // The match is 400 to 408 up page one: its top, two lines higher, is 792 - 424 = 368 down.
    expect(jump).toHaveBeenLastCalledWith(0, { across: 0, down: 368 / 792 });
    expect(hook.result.current.tints.get(0)?.current).toHaveLength(1);
    expect(hook.result.current.tints.get(1)?.found).toHaveLength(1);
    // accessibility.md "The accessible tree": the tree marks the matches in the page's text by their spans.
    expect(hook.result.current.tints.get(0)?.spans).toEqual({ found: [], current: [[2, 5]] });
    expect(hook.result.current.tints.get(1)?.spans).toEqual({ found: [[0, 3]], current: [] });
  });

  it('steps through the results round the ends, by the actions too', async () => {
    const { hook, jump } = find();
    act(() => hook.result.current.actions[FIND]!.run());
    act(() => hook.result.current.ask('fox'));
    await settle();
    await act(async () => hook.result.current.actions[FIND_NEXT]!.run());
    expect(hook.result.current.current).toBe(1);
    expect(jump).toHaveBeenLastCalledWith(1, expect.anything());
    await act(async () => hook.result.current.step(1));
    expect(hook.result.current.current).toBe(0);
    await act(async () => hook.result.current.actions[FIND_PREVIOUS]!.run());
    expect(hook.result.current.current).toBe(1);
    await act(async () => hook.result.current.choose(0));
    expect(hook.result.current.current).toBe(0);
    act(() => hook.result.current.choose(9));
    expect(hook.result.current.current).toBe(0);
  });

  it('follows a bookmark found, and searches again when an option changes', async () => {
    const { hook, follow, engine } = find();
    act(() => hook.result.current.actions[FIND]!.run());
    act(() => hook.result.current.ask('fox'));
    act(() => hook.result.current.setOption('bookmarks', true));
    expect(hook.result.current.options.bookmarks).toBe(true);
    await settle();
    expect(engine.outline).toHaveBeenCalled();
    expect(follow).toHaveBeenCalledWith(null);
    expect(hook.result.current.count).toBe('1 of 3');
  });

  it('stops a search when a newer query begins', async () => {
    const { hook, engine } = find();
    act(() => hook.result.current.actions[FIND]!.run());
    act(() => hook.result.current.ask('fox'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PDF_FIND_SETTLE_MS - 1);
    });
    act(() => hook.result.current.ask('b'));
    await settle();
    expect(engine.pageText).toHaveBeenCalledTimes(2);
    expect(hook.result.current.count).toBe('1 of 1');
  });

  it('binds no step without results, and closes, taking the results away', async () => {
    const { hook } = find();
    act(() => hook.result.current.actions[FIND]!.run());
    expect(hook.result.current.actions[FIND_NEXT]).toBeUndefined();
    act(() => hook.result.current.step(1));
    act(() => hook.result.current.ask('fox'));
    await settle();
    act(() => hook.result.current.setListOpen(true));
    act(() => hook.result.current.close());
    expect(hook.result.current).toMatchObject({
      open: false,
      listOpen: false,
      progress: null,
      count: '',
    });
    expect(hook.result.current.tints.size).toBe(0);
  });

  it('goes to a result’s page where its matrix cannot be read', async () => {
    const { hook, jump, engine } = find();
    engine.pageMatrix.mockResolvedValue(null);
    act(() => hook.result.current.actions[FIND]!.run());
    act(() => hook.result.current.ask('fox'));
    await settle();
    expect(jump).toHaveBeenLastCalledWith(0, undefined);
  });

  it('searches nothing for an empty query', async () => {
    const { hook, engine } = find();
    act(() => hook.result.current.actions[FIND]!.run());
    act(() => hook.result.current.ask('  '));
    await settle();
    expect(engine.pageText).not.toHaveBeenCalled();
  });
});

describe('finding before the engine is there', () => {
  it('searches nothing', async () => {
    const hook = renderHook(() =>
      usePdfFind({ engine: null, pages: PAGES, turns: 0, jump: vi.fn(), follow: vi.fn() }),
    );
    act(() => hook.result.current.actions[FIND]!.run());
    act(() => hook.result.current.ask('fox'));
    await settle();
    expect(hook.result.current.progress).toBeNull();
  });
});

describe('what the count says', () => {
  const result = {
    kind: 'text' as const,
    page: 0,
    span: [0, 1] as const,
    quads: [],
    snippet: { before: '', match: 'a', after: '' },
  };

  it('says the search under way, none found, the place among many, and more than it lists', () => {
    expect(pdfFindCount(null, null, 400)).toBe('');
    expect(pdfFindCount({ results: [], total: 0, searched: 120 }, null, 400)).toBe(
      'Searching 120 of 400 pages…',
    );
    expect(pdfFindCount({ results: [], total: 0, searched: 400 }, null, 400)).toBe('No results');
    expect(pdfFindCount({ results: [result], total: 41, searched: 2 }, 0, 2)).toBe('1 of 1+');
    expect(pdfFindCount({ results: [result, result], total: 2, searched: 2 }, 1, 2)).toBe('2 of 2');
    expect(pdfFindCount({ results: [result], total: 1, searched: 2 }, null, 2)).toBe('1 of 1');
  });
});

// editing-text.md "Find and replace": Find and replace opens the field with its Replace row, which searches the text
// boxes' words as they stand; a change to them searches again quietly, keeping the current match; after a Replace the
// match past what it put is current.
describe('finding with the Replace row', () => {
  const boxOf = (first: number, words: string): TextBox => ({
    fragments: [first],
    lines: [[first]],
    corners: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ],
    angle: 0,
    text: words,
    runs: [{ text: words, look: first }],
    readable: true,
  });
  const BOXES = [boxOf(1, 'a fox'), boxOf(2, 'fox b')];
  const sourceOf = (texts = new Map<string, BoxText>()): PdfReplaceSource => ({
    pages: 2,
    pageTextBoxes: async (index) => ({ source: 'geometry', boxes: [BOXES[index]!], cut: false }),
    pageText: async () => null,
    layTextBox: async () => null,
    words: { texts, formats: new Map(), added: new Map() },
  });

  function replacing(boxes: PdfReplaceSource | null) {
    const jump = vi.fn();
    const { engine } = find();
    const hook = renderHook(
      (props: { boxes: PdfReplaceSource | null }) =>
        usePdfFind({ engine, pages: PAGES, turns: 0, jump, follow: vi.fn(), boxes: props.boxes }),
      { initialProps: { boxes } },
    );
    return { hook, jump };
  }

  it('is offered only where the boxes may be replaced, and Find alone opens without the row', async () => {
    expect(replacing(null).hook.result.current.actions[FIND_AND_REPLACE]).toBeUndefined();
    const { hook } = replacing(sourceOf());
    act(() => hook.result.current.actions[FIND_AND_REPLACE]!.run());
    expect(hook.result.current.replacing).toBe(true);
    act(() => hook.result.current.ask('fox'));
    await settle();
    expect(hook.result.current.progress?.results.map((result) => result.kind)).toEqual([
      'box',
      'box',
    ]);
    act(() => hook.result.current.actions[FIND]!.run());
    expect(hook.result.current.replacing).toBe(false);
  });

  it('closes the row as the boxes may no longer be replaced', () => {
    const { hook } = replacing(sourceOf());
    act(() => hook.result.current.actions[FIND_AND_REPLACE]!.run());
    hook.rerender({ boxes: null });
    expect(hook.result.current.replacing).toBe(false);
  });

  it('searches again quietly as the words change, keeping the current match where it can', async () => {
    const { hook, jump } = replacing(sourceOf());
    act(() => hook.result.current.actions[FIND_AND_REPLACE]!.run());
    act(() => hook.result.current.ask('fox'));
    await settle();
    await act(async () => hook.result.current.step(1));
    expect(hook.result.current.current).toBe(1);
    const jumps = jump.mock.calls.length;
    hook.rerender({ boxes: sourceOf(new Map([['0:1', [{ text: 'a fox fox', look: 1 }]]])) });
    await settle();
    expect(hook.result.current.current).toBe(1);
    expect(hook.result.current.progress?.results).toHaveLength(3);
    // A match in a box's words is tinted, but is not the pages' text the tree marks.
    expect(hook.result.current.tints.get(0)?.found).toHaveLength(1);
    expect(hook.result.current.tints.get(0)?.current).toHaveLength(1);
    expect(hook.result.current.tints.get(0)?.spans).toEqual({ found: [], current: [] });
    expect(jump.mock.calls.length).toBe(jumps);
    expect(track).toHaveBeenCalledTimes(1);
    // Fewer matches than the current: the last; none: none.
    hook.rerender({ boxes: sourceOf(new Map([['1:2', [{ text: 'b', look: 2 }]]])) });
    await settle();
    expect(hook.result.current.current).toBe(0);
    hook.rerender({
      boxes: sourceOf(
        new Map([
          ['0:1', [{ text: 'a', look: 1 }]],
          ['1:2', [{ text: 'b', look: 2 }]],
        ]),
      ),
    });
    await settle();
    expect(hook.result.current.current).toBeNull();
  });

  it('goes on past a replacement, round to the first, or nowhere with none left', async () => {
    const { hook, jump } = replacing(sourceOf());
    act(() => hook.result.current.actions[FIND_AND_REPLACE]!.run());
    act(() => hook.result.current.ask('fox'));
    await settle();
    // "fox" replaced by "foxes" in the first box: the match it made is passed over.
    act(() => hook.result.current.resume({ at: 0, key: '0:1', from: 7 }));
    hook.rerender({ boxes: sourceOf(new Map([['0:1', [{ text: 'a foxes', look: 1 }]]])) });
    await settle();
    expect(hook.result.current.current).toBe(1);
    expect(jump).toHaveBeenLastCalledWith(1, expect.anything());
    // The last replaced: round to the first.
    act(() => hook.result.current.resume({ at: 1, key: '1:2', from: 3 }));
    hook.rerender({
      boxes: sourceOf(
        new Map([
          ['0:1', [{ text: 'a foxes', look: 1 }]],
          ['1:2', [{ text: 'cat b', look: 2 }]],
        ]),
      ),
    });
    await settle();
    expect(hook.result.current.current).toBe(0);
    act(() => hook.result.current.resume({ at: 0, key: '0:1', from: 7 }));
    hook.rerender({
      boxes: sourceOf(
        new Map([
          ['0:1', [{ text: 'a cat', look: 1 }]],
          ['1:2', [{ text: 'cat b', look: 2 }]],
        ]),
      ),
    });
    await settle();
    expect(hook.result.current.current).toBeNull();
  });
});

describe('where a Replace goes on', () => {
  const result = (page: number, first: number, start: number) =>
    ({
      kind: 'box',
      page,
      box: { fragments: [first] },
      span: [start, start + 3],
      quads: [],
      snippet: { before: '', match: '', after: '' },
    }) as unknown as PdfFindResult;

  it('waits for the search to reach the match past the replacement', () => {
    const progress = { results: [result(0, 1, 0)], total: 1, searched: 1 };
    expect(resumedAt(progress, 3, { at: 0, key: '0:1', from: 5 })).toBeNull();
    expect(resumedAt({ ...progress, searched: 3 }, 3, { at: 0, key: '0:1', from: 5 })).toBe(0);
    const on = {
      results: [result(0, 1, 0), result(0, 1, 6), result(1, 2, 0)],
      total: 3,
      searched: 2,
    };
    expect(resumedAt(on, 3, { at: 0, key: '0:1', from: 5 })).toBe(1);
    expect(resumedAt(on, 3, { at: 0, key: '0:1', from: 9 })).toBe(2);
    expect(
      resumedAt({ results: [], total: 0, searched: 3 }, 3, { at: 0, key: '0:1', from: 1 }),
    ).toBeNull();
  });
});
