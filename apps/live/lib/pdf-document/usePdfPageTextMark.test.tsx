// @vitest-environment jsdom
// docs/specs/035-pdf-documents/marks.md "Making a mark": a drag across a page's text with a text tool in hand shows the
// text under it as it goes, the latest place always following, and hands the text it covered over once let go.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PageText, type PagePoint, type Quad, type TextSelection } from '@livedoc/pdf-documents';
import type { PdfAreaMarking } from './pdf-area-highlight';
import { usePdfPageTextMark } from './usePdfPageTextMark';

const quadAt = (x: number): Quad => [x, 10, x + 5, 10, x, 0, x + 5, 0];

/** An engine whose answers arrive when the test says. */
function slowEngine() {
  const asked: { to: PagePoint; answer: (selection: TextSelection | null) => void }[] = [];
  const selectText = vi.fn(
    (_index: number, _from: PagePoint, to: PagePoint) =>
      new Promise<TextSelection | null>((answer) => asked.push({ to, answer })),
  );
  return { engine: { selectText }, asked };
}

const settle = () => act(async () => {});

describe('usePdfPageTextMark', () => {
  it('asks one place at a time, the latest following, and shows each answer', async () => {
    const { engine, asked } = slowEngine();
    const onMark = vi.fn();
    const hook = renderHook(() => usePdfPageTextMark({ index: 2, engine, onMark }));
    // No drag: nothing is asked.
    act(() => hook.result.current.move({ x: 1, y: 1 }));
    expect(engine.selectText).not.toHaveBeenCalled();
    act(() => hook.result.current.begin({ x: 0, y: 0 }));
    expect(hook.result.current.dragging()).toBe(true);
    act(() => hook.result.current.move({ x: 10, y: 0 }));
    act(() => hook.result.current.move({ x: 20, y: 0 }));
    act(() => hook.result.current.move({ x: 30, y: 0 }));
    expect(asked).toHaveLength(1);
    asked[0]!.answer({ text: 'a', quads: [quadAt(10)] });
    await settle();
    expect(hook.result.current.preview).toEqual([quadAt(10)]);
    // The latest place, never the one between.
    expect(asked.map((ask) => ask.to.x)).toEqual([10, 30]);
    asked[1]!.answer(null);
    await settle();
    expect(hook.result.current.preview).toEqual([]);
  });

  it('marks the text the drag covered once let go, and lets a late answer go', async () => {
    const { engine, asked } = slowEngine();
    const onMark = vi.fn();
    const hook = renderHook(() => usePdfPageTextMark({ index: 2, engine, onMark }));
    act(() => hook.result.current.begin({ x: 0, y: 0 }));
    act(() => hook.result.current.move({ x: 10, y: 0 }));
    act(() => hook.result.current.end({ x: 40, y: 0 }));
    expect(hook.result.current.dragging()).toBe(false);
    // The answer to the drag's last move arrives after it ended: shown nowhere.
    asked[0]!.answer({ text: 'late', quads: [quadAt(10)] });
    const selection = { text: 'Lease', quads: [quadAt(0)] };
    asked[1]!.answer(selection);
    await settle();
    expect(hook.result.current.preview).toEqual([]);
    expect(onMark).toHaveBeenCalledExactlyOnceWith(2, selection);
  });

  it('marks nothing for a drag let go unmade, for no drag, or over no text', async () => {
    const { engine, asked } = slowEngine();
    const onMark = vi.fn();
    const hook = renderHook(() => usePdfPageTextMark({ index: 0, engine, onMark }));
    act(() => hook.result.current.end({ x: 1, y: 1 }));
    act(() => hook.result.current.begin({ x: 0, y: 0 }));
    act(() => hook.result.current.end(null));
    act(() => hook.result.current.begin({ x: 0, y: 0 }));
    act(() => hook.result.current.end({ x: 9, y: 9 }));
    asked[0]!.answer(null);
    await settle();
    expect(onMark).not.toHaveBeenCalled();
  });

  // redaction-and-protection.md "Marking": with Mark for redaction in hand, a drag begun on no text marks an area.
  describe('with an area tool in hand', () => {
    // "Ada" at x 100 to 118, y 700 to 712.
    const page = PageText.of(
      [...'Ada'].map((c) => c.codePointAt(0)!),
      [100, 700, 106, 712, 106, 700, 112, 712, 112, 700, 118, 712],
    );
    const texts = { read: vi.fn(async () => page), tags: vi.fn(async () => null) };
    const marking = (mark: PdfAreaMarking['mark'], overText = true): PdfAreaMarking => ({
      ...{ overText, look: null, mark },
    });

    it('marks the area a drag begun on no text spans, with the text under it, its box shown as it goes', async () => {
      const { engine } = slowEngine();
      const onMark = vi.fn();
      const onArea = vi.fn();
      const hook = renderHook(() =>
        usePdfPageTextMark({ index: 1, engine, onMark, texts, areas: marking(onArea) }),
      );
      act(() => hook.result.current.begin({ x: 300, y: 300 }));
      await settle();
      act(() => hook.result.current.move({ x: 90, y: 720 }));
      expect(hook.result.current.areaPreview).toEqual([90, 300, 300, 720]);
      expect(engine.selectText).not.toHaveBeenCalled();
      act(() => hook.result.current.end({ x: 90, y: 720 }));
      await settle();
      expect(hook.result.current.areaPreview).toBeNull();
      expect(onArea).toHaveBeenCalledExactlyOnceWith(1, [90, 300, 300, 720], 'Ada');
      expect(onMark).not.toHaveBeenCalled();
    });

    it('shows the area where the pointer is once the page’s text, read late, says the drag began on none', async () => {
      const { engine } = slowEngine();
      let answer: (text: typeof page) => void = () => {};
      const late = {
        read: vi.fn(() => new Promise<typeof page>((done) => (answer = done))),
        tags: vi.fn(async () => null),
      };
      const hook = renderHook(() =>
        usePdfPageTextMark({
          ...{ index: 1, engine, onMark: vi.fn(), texts: late },
          areas: marking(vi.fn()),
        }),
      );
      act(() => hook.result.current.begin({ x: 300, y: 300 }));
      act(() => hook.result.current.move({ x: 340, y: 360 }));
      expect(hook.result.current.areaPreview).toBeNull();
      act(() => answer(page));
      await settle();
      expect(hook.result.current.areaPreview).toEqual([300, 300, 340, 360]);
    });

    it('marks the text a drag begun on text covers, and nothing for an area too small', async () => {
      const { engine, asked } = slowEngine();
      const onMark = vi.fn();
      const onArea = vi.fn();
      const hook = renderHook(() =>
        usePdfPageTextMark({ index: 1, engine, onMark, texts, areas: marking(onArea) }),
      );
      act(() => hook.result.current.begin({ x: 103, y: 706 }));
      act(() => hook.result.current.end({ x: 117, y: 706 }));
      await settle();
      const selection = { text: 'Ada', quads: [quadAt(100)] };
      asked.at(-1)!.answer(selection);
      await settle();
      expect(onMark).toHaveBeenCalledExactlyOnceWith(1, selection);
      act(() => hook.result.current.begin({ x: 300, y: 300 }));
      act(() => hook.result.current.end({ x: 301, y: 340 }));
      await settle();
      expect(onArea).not.toHaveBeenCalled();
    });

    // marks.md "Making a mark": the gap between two words is no text, and the line is still what is meant.
    it.each([true, false])(
      'marks the text a level drag begun between two words covers (an area over text: %s)',
      async (overText) => {
        const { engine, asked } = slowEngine();
        const onMark = vi.fn();
        const onArea = vi.fn();
        const hook = renderHook(() =>
          usePdfPageTextMark({ index: 1, engine, onMark, texts, areas: marking(onArea, overText) }),
        );
        act(() => hook.result.current.begin({ x: 97, y: 706 }));
        await settle();
        act(() => hook.result.current.move({ x: 112, y: 706 }));
        const selection = { text: 'Ad', quads: [quadAt(100)] };
        asked[0]!.answer(selection);
        await settle();
        expect(hook.result.current.preview).toEqual([quadAt(100)]);
        act(() => hook.result.current.end({ x: 112, y: 706 }));
        asked.at(-1)!.answer(selection);
        await settle();
        expect(onMark).toHaveBeenCalledExactlyOnceWith(1, selection);
        expect(onArea).not.toHaveBeenCalled();
      },
    );

    // marks.md "Kinds": Highlight's area is where there is no text to mark.
    it('marks the text once an area that may hold none meets it, and the area again once it leaves', async () => {
      const { engine, asked } = slowEngine();
      const onMark = vi.fn();
      const onArea = vi.fn();
      const hook = renderHook(() =>
        usePdfPageTextMark({ index: 1, engine, onMark, texts, areas: marking(onArea, false) }),
      );
      act(() => hook.result.current.begin({ x: 60, y: 690 }));
      await settle();
      act(() => hook.result.current.move({ x: 90, y: 720 }));
      expect(hook.result.current.areaPreview).toEqual([60, 690, 90, 720]);
      act(() => hook.result.current.move({ x: 118, y: 720 }));
      expect(hook.result.current.areaPreview).toBeNull();
      // The text's answer, come once the drag has left it, shows nothing.
      act(() => hook.result.current.move({ x: 88, y: 720 }));
      asked[0]!.answer({ text: 'Ada', quads: [quadAt(100)] });
      await settle();
      expect(hook.result.current.preview).toEqual([]);
      act(() => hook.result.current.end({ x: 88, y: 720 }));
      await settle();
      expect(onArea).toHaveBeenCalledExactlyOnceWith(1, [60, 690, 88, 720], '');
      act(() => hook.result.current.begin({ x: 60, y: 690 }));
      act(() => hook.result.current.end({ x: 118, y: 720 }));
      await settle();
      asked.at(-1)!.answer({ text: 'Ada', quads: [quadAt(100)] });
      await settle();
      expect(onMark).toHaveBeenCalledOnce();
      expect(onArea).toHaveBeenCalledOnce();
    });
  });
});
