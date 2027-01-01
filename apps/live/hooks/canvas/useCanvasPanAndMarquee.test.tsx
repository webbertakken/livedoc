// @vitest-environment jsdom

import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { canvasGestureNow, resetCanvasGesturesForTests } from '@/lib/canvas-gesture';
import { resetPenPresenceForTests, watchPenPresence } from '@/lib/pen-presence';
import { landReleases } from '@/lib/release-task';
import { useCanvasPanAndMarquee } from './useCanvasPanAndMarquee';

// Held Space turns a canvas drag into a pan (docs/specs/008-canvas/canvas-and-palette.md). The pointerdown reads the
// ref; the cursor is rendered from the state, so both must follow the key.
function setup() {
  return renderHook(() =>
    useCanvasPanAndMarquee({
      viewportZoom: 1,
      setViewportOffset: vi.fn(),
      elements: [],
      wrapperRef: { current: null },
      onDeselect: vi.fn(),
      onSelectMarquee: vi.fn(),
    }),
  );
}

const key = (type: 'keydown' | 'keyup', target: EventTarget = document.body) =>
  act(() => {
    target.dispatchEvent(new KeyboardEvent(type, { code: 'Space', bubbles: true }));
  });

describe('useCanvasPanAndMarquee space-held modifier', () => {
  it('renders held while Space is down, and released on keyup', () => {
    const { result } = setup();
    expect(result.current.spaceHeld).toBe(false);

    key('keydown');
    expect(result.current.spaceHeld).toBe(true);
    expect(result.current.spaceHeldRef.current).toBe(true);

    key('keyup');
    expect(result.current.spaceHeld).toBe(false);
    expect(result.current.spaceHeldRef.current).toBe(false);
  });

  it('ignores Space typed into a text field', () => {
    const { result } = setup();
    const input = document.createElement('input');
    document.body.append(input);
    key('keydown', input);
    expect(result.current.spaceHeld).toBe(false);
    expect(result.current.spaceHeldRef.current).toBe(false);
    input.remove();
  });
});

// docs/specs/023-draw-mode/draw-mode.md "Selecting": Shift with Select on a whiteboard always
// drags a selection box that adds to the selection; a Shift-click on an element toggles it.
describe('useCanvasPanAndMarquee additive marquee', () => {
  const square = { id: 'a', type: 'shape', shape: 'square', x: 10, y: 10, width: 20, height: 20 };
  function additive(current: string[] = ['z']) {
    const deps = {
      viewportZoom: 1,
      setViewportOffset: vi.fn(),
      elements: [square] as never,
      wrapperRef: {
        current: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 500, height: 500 }) },
      } as never,
      onDeselect: vi.fn(),
      onSelectMarquee: vi.fn(),
      onShiftSelect: vi.fn(),
      currentSelection: () => new Set(current),
    };
    const hook = renderHook(() => useCanvasPanAndMarquee(deps));
    return { deps, hook };
  }
  const up = (x: number, y: number) =>
    act(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y }));
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: x, clientY: y }));
    });

  // docs/specs/008-canvas/canvas-performance.md "A release lands in a task of its own".
  it('takes the box away at the release and selects in the next task', () => {
    const { deps, hook } = additive();
    act(() => hook.result.current.setMarquee({ startX: 0, startY: 0, currentX: 0, currentY: 0 }));
    up(100, 100);
    expect(hook.result.current.marquee).toBeNull();
    expect(deps.onSelectMarquee).not.toHaveBeenCalled();
    act(() => landReleases());
    expect(deps.onSelectMarquee).toHaveBeenCalledWith(new Set(['a']));
  });

  it('adds what the box encloses to the selection', () => {
    const { deps, hook } = additive();
    act(() =>
      hook.result.current.setMarquee({
        startX: 0,
        startY: 0,
        currentX: 0,
        currentY: 0,
        additive: true,
      }),
    );
    up(100, 100);
    act(() => landReleases());
    expect(deps.onSelectMarquee).toHaveBeenCalledWith(new Set(['z', 'a']));
  });

  it('toggles the pressed element on a click, and never deselects', () => {
    const { deps, hook } = additive();
    act(() =>
      hook.result.current.setMarquee({
        startX: 15,
        startY: 15,
        currentX: 15,
        currentY: 15,
        additive: true,
        clickTarget: 'a',
      }),
    );
    up(16, 15);
    expect(deps.onShiftSelect).toHaveBeenCalledWith('a');
    expect(deps.onDeselect).not.toHaveBeenCalled();
  });

  it('keeps the selection on a Shift-click on empty board', () => {
    const { deps, hook } = additive();
    act(() =>
      hook.result.current.setMarquee({
        startX: 300,
        startY: 300,
        currentX: 300,
        currentY: 300,
        additive: true,
      }),
    );
    up(300, 300);
    expect(deps.onDeselect).not.toHaveBeenCalled();
    expect(deps.onShiftSelect).not.toHaveBeenCalled();
  });
});

// A rotated element is selected by the box it is drawn in (docs/specs/008-canvas/canvas-and-palette.md
// "Rotation"): its turned corners, not its unrotated box.
describe('useCanvasPanAndMarquee rotated elements', () => {
  // A 60 x 10 bar centred on (50, 50), stood upright: drawn across x 45..55, y 20..80.
  const bar = {
    id: 'r',
    type: 'shape',
    shape: 'square',
    x: 20,
    y: 45,
    width: 60,
    height: 10,
    rotation: 90,
  };
  function sweep(from: [number, number], to: [number, number]) {
    const deps = {
      viewportZoom: 1,
      setViewportOffset: vi.fn(),
      elements: [bar] as never,
      wrapperRef: {
        current: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 500, height: 500 }) },
      } as never,
      onDeselect: vi.fn(),
      onSelectMarquee: vi.fn(),
    };
    const hook = renderHook(() => useCanvasPanAndMarquee(deps));
    act(() =>
      hook.result.current.setMarquee({
        startX: from[0],
        startY: from[1],
        currentX: from[0],
        currentY: from[1],
      }),
    );
    act(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: to[0], clientY: to[1] }));
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: to[0], clientY: to[1] }));
    });
    act(() => landReleases());
    return deps.onSelectMarquee.mock.calls[0]![0] as Set<string>;
  }

  it('selects it when the box holds its drawn corners', () => {
    expect(sweep([40, 15], [60, 85])).toEqual(new Set(['r']));
  });

  it('leaves it when the box holds only its unrotated footprint', () => {
    expect(sweep([15, 40], [85, 60])).toEqual(new Set());
  });
});

// docs/specs/008-canvas/canvas-performance.md: a pan and a marquee are canvas gestures.
describe('useCanvasPanAndMarquee gestures', () => {
  afterEach(() => resetCanvasGesturesForTests());

  it('opens a pan for as long as one is held', () => {
    const { result } = setup();
    act(() =>
      result.current.setPan({
        startClientX: 0,
        startClientY: 0,
        startOffsetX: 0,
        startOffsetY: 0,
        movedRef: { current: false },
        pointerId: 1,
        pointerType: 'mouse',
      }),
    );
    expect(canvasGestureNow()).toBe('pan');
    act(() => result.current.setPan(null));
    expect(canvasGestureNow()).toBe('idle');
  });

  it('opens one marquee however often the box moves', () => {
    const { result } = setup();
    act(() => result.current.setMarquee({ startX: 0, startY: 0, currentX: 0, currentY: 0 }));
    expect(canvasGestureNow()).toBe('marquee');
    act(() => result.current.setMarquee((m) => (m ? { ...m, currentX: 40 } : m)));
    act(() => result.current.setMarquee(null));
    expect(canvasGestureNow()).toBe('idle');
  });

  it('closes an open gesture on unmount', () => {
    const { result, unmount } = setup();
    act(() => result.current.setMarquee({ startX: 0, startY: 0, currentX: 0, currentY: 0 }));
    unmount();
    expect(canvasGestureNow()).toBe('idle');
  });
});

// A press that never moved is a tap: it runs the pan's own tap when it has one (docs/specs/008-canvas/avatar-mode.md
// "Walking"), and otherwise deselects. A pinch is never a tap.
describe('useCanvasPanAndMarquee tap', () => {
  function tapSetup(pinching = false) {
    const onDeselect = vi.fn();
    const onTap = vi.fn();
    const view = renderHook(() =>
      useCanvasPanAndMarquee({
        viewportZoom: 1,
        setViewportOffset: vi.fn(),
        elements: [],
        wrapperRef: { current: null },
        onDeselect,
        onSelectMarquee: vi.fn(),
        isPinchingRef: { current: pinching },
      }),
    );
    const begin = (withTap: boolean) =>
      act(() =>
        view.result.current.setPan({
          startClientX: 10,
          startClientY: 10,
          startOffsetX: 0,
          startOffsetY: 0,
          movedRef: { current: false },
          pointerId: 1,
          pointerType: 'mouse',
          ...(withTap ? { onTap } : {}),
        }),
      );
    const pointer = (type: string, x = 10) =>
      act(() => {
        window.dispatchEvent(
          Object.assign(new Event(type), { clientX: x, clientY: 10, pointerId: 1 }),
        );
      });
    return { begin, pointer, onDeselect, onTap };
  }

  it('runs the tap instead of deselecting', () => {
    const t = tapSetup();
    t.begin(true);
    t.pointer('pointerup');
    expect(t.onTap).toHaveBeenCalledTimes(1);
    expect(t.onDeselect).not.toHaveBeenCalled();
  });

  it('deselects on a tap with no tap of its own', () => {
    const t = tapSetup();
    t.begin(false);
    t.pointer('pointerup');
    expect(t.onDeselect).toHaveBeenCalledTimes(1);
  });

  it('is no tap once the press moved', () => {
    const t = tapSetup();
    t.begin(true);
    t.pointer('pointermove', 60);
    t.pointer('pointerup', 60);
    expect(t.onTap).not.toHaveBeenCalled();
  });

  it('is no tap once a second finger made it a pinch', () => {
    const t = tapSetup(true);
    t.begin(true);
    t.pointer('pointermove', 11);
    t.pointer('pointerup', 11);
    expect(t.onTap).not.toHaveBeenCalled();
    expect(t.onDeselect).not.toHaveBeenCalled();
  });
});

// docs/specs/008-canvas/canvas-and-palette.md "Touch": a second finger makes the gesture a pinch, which pans and zooms;
// the selection box the first finger began goes, and its release selects nothing.
describe('useCanvasPanAndMarquee and a second finger', () => {
  it('drops the box once a pinch begins, selecting and deselecting nothing', () => {
    const pinching = { current: false };
    const deps = {
      viewportZoom: 1,
      setViewportOffset: vi.fn(),
      elements: [] as never,
      wrapperRef: {
        current: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 500, height: 500 }) },
      } as never,
      onDeselect: vi.fn(),
      onSelectMarquee: vi.fn(),
      isPinchingRef: pinching,
    };
    const hook = renderHook(() => useCanvasPanAndMarquee(deps));
    act(() => hook.result.current.setMarquee({ startX: 0, startY: 0, currentX: 0, currentY: 0 }));
    pinching.current = true;
    act(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 80, clientY: 80 }));
    });
    expect(hook.result.current.marquee).toBeNull();
    act(() => {
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: 90, clientY: 90 }));
    });
    expect(deps.onSelectMarquee).not.toHaveBeenCalled();
    expect(deps.onDeselect).not.toHaveBeenCalled();
  });
});

// docs/specs/023-draw-mode/draw-mode.md "Touch and pen input": a pan follows only the pointer that started it, and a
// finger pan holds still while a pen is near.
describe('useCanvasPanAndMarquee pan ownership', () => {
  afterEach(resetPenPresenceForTests);

  function panSetup(pointerType: string) {
    const setViewportOffset = vi.fn();
    const onDeselect = vi.fn();
    const view = renderHook(() =>
      useCanvasPanAndMarquee({
        viewportZoom: 1,
        setViewportOffset,
        elements: [],
        wrapperRef: { current: null },
        onDeselect,
        onSelectMarquee: vi.fn(),
      }),
    );
    act(() =>
      view.result.current.setPan({
        startClientX: 100,
        startClientY: 100,
        startOffsetX: 0,
        startOffsetY: 0,
        movedRef: { current: false },
        pointerId: 1,
        pointerType,
      }),
    );
    const pointer = (type: string, pointerId: number, x: number, extra: object = {}) =>
      act(() => {
        window.dispatchEvent(
          Object.assign(new Event(type), { clientX: x, clientY: 100, pointerId, ...extra }),
        );
      });
    return { view, pointer, setViewportOffset, onDeselect };
  }

  it('never moves with a hovering pen', () => {
    const t = panSetup('touch');
    t.pointer('pointermove', 9, 300, { pointerType: 'pen' });
    t.pointer('pointerup', 1, 100);
    expect(t.setViewportOffset).not.toHaveBeenCalled();
  });

  it('is not ended by another pointer lifting or cancelled', () => {
    const t = panSetup('touch');
    t.pointer('pointerup', 9, 100);
    t.pointer('pointercancel', 9, 100);
    expect(t.view.result.current.pan).not.toBeNull();
    t.pointer('pointerup', 1, 100);
    expect(t.view.result.current.pan).toBeNull();
  });

  it('ends when its own pointer is cancelled', () => {
    const t = panSetup('touch');
    t.pointer('pointercancel', 1, 100);
    expect(t.view.result.current.pan).toBeNull();
    expect(t.onDeselect).not.toHaveBeenCalled();
  });

  it('lands where its pointer was when the browser cancels it', () => {
    const t = panSetup('touch');
    t.pointer('pointermove', 1, 130);
    t.pointer('pointercancel', 1, 130);
    expect(t.setViewportOffset).toHaveBeenLastCalledWith({ x: 30, y: 0 });
    expect(t.view.result.current.pan).toBeNull();
  });

  it('follows its own pointer', () => {
    const t = panSetup('touch');
    t.pointer('pointermove', 1, 140);
    t.pointer('pointerup', 1, 140);
    expect(t.setViewportOffset).toHaveBeenLastCalledWith({ x: 40, y: 0 });
  });

  it('holds a finger pan still while a pen is near, and the palm lifting deselects nothing', () => {
    const stop = watchPenPresence(document);
    const t = panSetup('touch');
    act(() => {
      document.body.dispatchEvent(
        Object.assign(new Event('pointerover', { bubbles: true }), {
          pointerType: 'pen',
          pointerId: 9,
        }),
      );
    });
    t.pointer('pointermove', 1, 140);
    t.pointer('pointerup', 1, 140);
    expect(t.setViewportOffset).not.toHaveBeenCalled();
    expect(t.onDeselect).not.toHaveBeenCalled();
    stop();
  });

  it('lets a mouse pan on while a pen is near', () => {
    const stop = watchPenPresence(document);
    act(() => {
      document.body.dispatchEvent(
        Object.assign(new Event('pointerover', { bubbles: true }), {
          pointerType: 'pen',
          pointerId: 9,
        }),
      );
    });
    const t = panSetup('mouse');
    t.pointer('pointermove', 1, 140);
    t.pointer('pointerup', 1, 140);
    expect(t.setViewportOffset).toHaveBeenLastCalledWith({ x: 40, y: 0 });
    stop();
  });
});
