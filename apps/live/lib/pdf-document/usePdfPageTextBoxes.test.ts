// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PageTextBoxes, TextBox } from '@livedoc/pdf-documents';
import { usePdfPageTextBoxes } from './usePdfPageTextBoxes';

const logged = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => logged);

// editing-text.md "Text boxes": a page's boxes are read while the person is in Editing once its picture is drawn,
// once a file opened: a page drawn again in another look keeps them, so a caret in one stays. They are gone on leaving
// Editing; a read that fails leaves no boxes and is logged.

const BOX: TextBox = {
  fragments: [0],
  lines: [[0]],
  corners: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ],
  angle: 0,
  text: 'Words',
  runs: [],
  readable: true,
};

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

describe('a page’s text boxes', () => {
  const engineOf = () => ({
    pageTextBoxes: vi.fn(async (): Promise<PageTextBoxes> => ({
      source: 'geometry',
      boxes: [BOX],
      cut: false,
      language: 'en-GB',
    })),
  });
  type Props = { engine: ReturnType<typeof engineOf>; drawn: boolean; editing: boolean };

  it('reads them once a file once drawn while Editing, the same boxes drawn again, none on leaving it', async () => {
    const engine = engineOf();
    const view = renderHook(
      ({ engine: from, drawn, editing }: Props) => usePdfPageTextBoxes(from, 2, drawn, editing),
      { initialProps: { engine, drawn: true, editing: false } },
    );
    await settle();
    expect([view.result.current, engine.pageTextBoxes.mock.calls.length]).toEqual([null, 0]);
    view.rerender({ engine, drawn: false, editing: true });
    await settle();
    expect(engine.pageTextBoxes).not.toHaveBeenCalled();
    view.rerender({ engine, drawn: true, editing: true });
    await settle();
    const read = view.result.current;
    // The file's own language comes with them (editing-text.md "Typing": Spelling).
    expect(read).toEqual({ boxes: [BOX], language: 'en-GB' });
    expect(engine.pageTextBoxes).toHaveBeenCalledWith(2, []);
    // Drawn again in another look (dark pages, layers, values filled): the very boxes kept, so the caret's stays.
    view.rerender({ engine, drawn: false, editing: true });
    view.rerender({ engine, drawn: true, editing: true });
    await settle();
    expect(view.result.current).toBe(read);
    expect(engine.pageTextBoxes).toHaveBeenCalledTimes(1);
    view.rerender({ engine, drawn: true, editing: false });
    expect(view.result.current).toBeNull();
    // A replaced stored file opens in another engine: its boxes are read anew.
    const replaced = engineOf();
    view.rerender({ engine: replaced, drawn: true, editing: true });
    await settle();
    expect(replaced.pageTextBoxes).toHaveBeenCalledTimes(1);
  });

  // editing-text.md "Split and Join": a box split or joined, or an edit made, reads the page again; a box that reads as
  // it did is the very box, so a caret in it stays.
  it('reads them again as the page’s claims change, keeping each box that reads as it did', async () => {
    const other: TextBox = { ...BOX, fragments: [1], lines: [[1]] };
    const engine = {
      pageTextBoxes: vi.fn(async (_index: number, claims: unknown) => ({
        source: 'geometry' as const,
        boxes: JSON.stringify(claims) === '[]' ? [{ ...BOX }] : [{ ...BOX }, other],
        cut: false,
      })),
    };
    const view = renderHook(
      ({ claims }: { claims: number[][][] }) => usePdfPageTextBoxes(engine, 0, true, true, claims),
      { initialProps: { claims: [] as number[][][] } },
    );
    await settle();
    const [first] = view.result.current!.boxes;
    view.rerender({ claims: [[[1]]] });
    // Until read again, the page keeps the boxes it has.
    expect(view.result.current!.boxes[0]).toBe(first);
    await settle();
    expect(view.result.current!.boxes).toEqual([BOX, other]);
    expect(view.result.current!.boxes[0]).toBe(first);
    view.rerender({ claims: [[[1]]] });
    await settle();
    expect(engine.pageTextBoxes).toHaveBeenCalledTimes(2);
  });

  it('answers no boxes for a page the engine has none of, and logs a read that fails', async () => {
    const empty = { pageTextBoxes: async () => null };
    const none = renderHook(() => usePdfPageTextBoxes(empty, 0, true, true));
    await settle();
    expect(none.result.current).toEqual({ boxes: [] });
    const stopped = { pageTextBoxes: async () => Promise.reject(new Error('stopped')) };
    const failed = renderHook(() => usePdfPageTextBoxes(stopped, 4, true, true));
    await settle();
    expect(failed.result.current).toBeNull();
    expect(logged.debugLog).toHaveBeenCalledWith('[pdf] boxes-failed page=5', expect.any(Error));
  });
});
