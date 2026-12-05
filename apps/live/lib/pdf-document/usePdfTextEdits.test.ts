// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PdfEngine, TextBox, TextBoxEdit, TextBoxLaidOut } from '@livedoc/pdf-documents';
import { textEditKey, usePdfTextEdits, type PdfTextEdits } from './usePdfTextEdits';

const logged = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => logged);

// editing-text.md "Typing": each change tells the engine every box typed in; the page changed is drawn again once the
// engine answers, and an answer overtaken by a later change is dropped.

const boxAt = (first: number): TextBox => ({
  fragments: [first],
  lines: [[first]],
  corners: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ],
  angle: 0,
  text: 'Words',
  runs: [{ text: 'Words', look: first }],
  readable: true,
});
const LAID = { missing: 0 } as TextBoxLaidOut;

type Answer = (laid: readonly (TextBoxLaidOut | null)[]) => void;

function engineAnswering() {
  const answers: Answer[] = [];
  const told: (readonly TextBoxEdit[])[] = [];
  const engine: Pick<PdfEngine, 'showTextEdits'> = {
    showTextEdits: (edits) => {
      told.push(edits);
      return new Promise((resolve) => answers.push(resolve));
    },
  };
  return { engine, answers, told };
}

describe('the text boxes typed in', () => {
  it('tells the engine every edit, holds each box’s words and draws the page again once answered', async () => {
    const { engine, answers, told } = engineAnswering();
    const view = renderHook(() => usePdfTextEdits(engine));
    const box = boxAt(3);
    act(() => view.result.current.edit(1, box, [{ text: 'Hi', look: 3 }]));
    expect(told[0]).toEqual([{ page: 1, lines: [[3]], text: [{ text: 'Hi', look: 3 }] }]);
    expect(view.result.current.texts.get(textEditKey(1, box))).toEqual([{ text: 'Hi', look: 3 }]);
    expect(view.result.current.drawings.get(1)).toBeUndefined();
    await act(async () => answers[0]!([LAID]));
    expect(view.result.current.laid.get('1:3')).toBe(LAID);
    expect(view.result.current.drawings.get(1)).toBe(1);
    act(() => view.result.current.edit(2, boxAt(5), [{ text: 'Yo', look: 5 }]));
    expect(told[1]!.map((edit) => edit.page)).toEqual([1, 2]);
  });

  it('drops an answer a later change overtook, drawing every page changed with the later one', async () => {
    const { engine, answers } = engineAnswering();
    const view = renderHook(() => usePdfTextEdits(engine));
    act(() => view.result.current.edit(0, boxAt(1), [{ text: 'a', look: 1 }]));
    act(() => view.result.current.edit(4, boxAt(2), [{ text: 'b', look: 2 }]));
    await act(async () => answers[0]!([LAID]));
    expect(view.result.current.laid.size).toBe(0);
    await act(async () => answers[1]!([LAID, LAID]));
    expect(view.result.current.laid.size).toBe(2);
    expect([...view.result.current.drawings]).toEqual([
      [0, 1],
      [4, 1],
    ]);
  });

  it('logs a box the engine could not lay out, and an engine that failed', async () => {
    const { engine, answers } = engineAnswering();
    const view = renderHook(() => usePdfTextEdits(engine));
    act(() => view.result.current.edit(0, boxAt(1), [{ text: 'a', look: 1 }]));
    await act(async () => answers[0]!([null]));
    expect(logged.debugLog).toHaveBeenCalledWith('[pdf] text-edit-failed page=1 reason=gone');
    const failing: Pick<PdfEngine, 'showTextEdits'> = {
      showTextEdits: () => Promise.reject(new Error('stopped')),
    };
    const other = renderHook(() => usePdfTextEdits(failing));
    await act(async () => other.result.current.edit(2, boxAt(1), [{ text: 'a', look: 1 }]));
    expect(logged.debugLog).toHaveBeenCalledWith(
      '[pdf] text-edit-failed page=3 reason=engine',
      expect.any(Error),
    );
  });

  it('forgets every edit for another engine, and edits nothing without one', () => {
    const first = engineAnswering();
    const second = engineAnswering();
    const view = renderHook<PdfTextEdits, { engine: Pick<PdfEngine, 'showTextEdits'> | null }>(
      ({ engine }) => usePdfTextEdits(engine),
      { initialProps: { engine: first.engine } },
    );
    act(() => view.result.current.edit(0, boxAt(1), [{ text: 'a', look: 1 }]));
    view.rerender({ engine: second.engine });
    expect(view.result.current.texts.size).toBe(0);
    act(() => view.result.current.edit(0, boxAt(2), [{ text: 'b', look: 2 }]));
    expect(second.told[0]).toHaveLength(1);
    view.rerender({ engine: null });
    act(() => view.result.current.edit(0, boxAt(2), [{ text: 'c', look: 2 }]));
    expect(second.told).toHaveLength(1);
  });
});
