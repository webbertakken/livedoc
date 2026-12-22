// @vitest-environment jsdom
// docs/specs/035-pdf-documents/marks.md "Making a mark": a line or shape shows as it is dragged, held to the page's box
// on screen; before the page is laid out there is no box to hold it to, and nothing shows. "Stamps": a press places the
// stamp, and before the page is drawn there is no page to place it on.
import { act, renderHook } from '@testing-library/react';
import { PageReading, PageRules } from '@livedoc/pdf-documents';
import type { PointerEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { PdfPageShaping } from './usePdfPageShape';
import type { PdfRulesOf } from './usePdfPageRules';
import { usePdfPageDraft } from './usePdfPageDraft';

const pointer = (
  x: number,
  y: number,
  held: Partial<Record<'metaKey' | 'ctrlKey' | 'shiftKey', boolean>> = {},
) =>
  ({
    clientX: x,
    clientY: y,
    button: 0,
    pointerId: 1,
    shiftKey: false,
    metaKey: false,
    ctrlKey: false,
    ...held,
    preventDefault: vi.fn(),
    currentTarget: { setPointerCapture: vi.fn() },
  }) as unknown as PointerEvent<HTMLElement>;

describe('a page’s draft', () => {
  it('shows a shape held to the page’s box, and none while the page has no box', () => {
    const shaping = {
      kind: 'line' as const,
      colour: '#d93025',
      opacity: 1,
      width: 2,
      onShape: vi.fn(),
    };
    const element = document.createElement('div');
    element.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect;
    const hook = renderHook<ReturnType<typeof usePdfPageDraft>, { box: HTMLElement | null }>(
      (props: { box: HTMLElement | null }) =>
        usePdfPageDraft({
          index: 0,
          ink: null,
          shaping,
          stamping: null,
          pointAt: (at) => at,
          reading: () => null,
          box: props.box,
          snapReach: 6,
        }),
      { initialProps: { box: element } },
    );
    act(() => {
      hook.result.current.down(pointer(10, 10));
      hook.result.current.move(pointer(500, 50));
    });
    expect(hook.result.current.draft).toEqual({
      colour: '#d93025',
      opacity: 1,
      shape: { kind: 'line', line: [10, 10, 100, 50], width: 2 },
    });
    hook.rerender({ box: null });
    act(() => {
      hook.result.current.up(pointer(500, 50), false);
      hook.result.current.down(pointer(10, 10));
      hook.result.current.move(pointer(50, 50));
    });
    expect(hook.result.current.draft).toBeNull();
  });
});

// "Snapping": an upright line at x 40, a level one at y 80, on a page of 100 by 100.
describe('a line or shape by the page’s own lines', () => {
  const RULES: PageRules = {
    ...PageRules.none(),
    lines: [
      [40, 0, 40, 100],
      [0, 80, 100, 80],
    ],
  };

  async function drawing(
    kind: 'line' | 'rectangle',
    rulesOf: PdfRulesOf = vi.fn(async () => RULES),
  ) {
    const element = document.createElement('div');
    element.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect;
    const onShape = vi.fn();
    const shaping: PdfPageShaping = {
      ...{ kind, colour: '#d93025', opacity: 1, width: 2, onShape, rulesOf },
    };
    const hook = renderHook(() =>
      usePdfPageDraft({
        ...{ index: 3, ink: null, shaping, stamping: null, box: element, snapReach: 6 },
        pointAt: (at) => at,
        reading: () => PageReading.of([0, 0, 100, 100], 0),
      }),
    );
    await act(async () => {});
    return { hook, onShape, rulesOf };
  }

  it('starts and ends on them, each shown while it is drawn', async () => {
    const { hook, onShape, rulesOf } = await drawing('rectangle');
    expect(rulesOf).toHaveBeenCalledExactlyOnceWith(3);
    act(() => void hook.result.current.down(pointer(43, 20)));
    expect(hook.result.current.snapped).toEqual([[40, 0, 40, 100]]);
    act(() => void hook.result.current.move(pointer(70, 77)));
    expect(hook.result.current.snapped).toEqual([[0, 80, 100, 80]]);
    expect(hook.result.current.draft?.shape).toMatchObject({ rect: [40, 20, 70, 80] });
    act(() => void hook.result.current.up(pointer(70, 77), true));
    expect(onShape.mock.calls[0]?.[1]).toMatchObject({ rect: [40, 20, 70, 80] });
    expect(hook.result.current.snapped).toEqual([]);
  });

  it('is not snapped while ⌘ or Ctrl is held, nor a box kept square', async () => {
    const { hook } = await drawing('rectangle');
    act(() => void hook.result.current.down(pointer(43, 20, { metaKey: true })));
    act(() => void hook.result.current.move(pointer(70, 77, { ctrlKey: true })));
    expect(hook.result.current.snapped).toEqual([]);
    expect(hook.result.current.draft?.shape).toMatchObject({ rect: [43, 20, 70, 77] });
    act(() => void hook.result.current.move(pointer(70, 77, { shiftKey: true })));
    expect(hook.result.current.draft?.shape).toMatchObject({ rect: [43, 20, 100, 77] });
  });

  it('snaps to the page’s edges alone where its lines could not be read', async () => {
    const { hook } = await drawing('line', async () => null);
    act(() => void hook.result.current.down(pointer(43, 20)));
    act(() => void hook.result.current.move(pointer(97, 77)));
    expect(hook.result.current.draft?.shape).toMatchObject({ line: [43, 20, 100, 77] });
  });
});

describe('a page’s stamp press', () => {
  const draft = (reading: () => PageReading | null, onStamp = vi.fn()) =>
    renderHook(() =>
      usePdfPageDraft({
        index: 2,
        ink: null,
        shaping: null,
        stamping: { onStamp },
        pointAt: (at) => at,
        reading,
        box: null,
        snapReach: 6,
      }),
    ).result.current;

  it('places the stamp where a press lands, on the page given', () => {
    const onStamp = vi.fn();
    const page = PageReading.of([0, 0, 612, 792], 90);
    const hook = draft(() => page, onStamp);
    expect(hook.active).toBe(true);
    expect(hook.down(pointer(40, 50))).toBe(true);
    expect(onStamp).toHaveBeenCalledWith(2, { x: 40, y: 50 }, page);
  });

  it('takes the press yet places nothing before the page is drawn', () => {
    const onStamp = vi.fn();
    expect(draft(() => null, onStamp).down(pointer(40, 50))).toBe(true);
    expect(onStamp).not.toHaveBeenCalled();
  });
});
