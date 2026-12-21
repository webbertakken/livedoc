// @vitest-environment jsdom
// building-fields.md "The field tools": Preview fields and P show the pages as they fill while building; again, P,
// Escape or building turned off ends it; nothing is previewed while not building, nor a key typed in a field.
import { act, renderHook } from '@testing-library/react';
import type { KeyboardEvent } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { debugLog } from '@/lib/debug-log';
import { PREVIEW_FIELDS } from './pdf-menus';
import { usePdfFieldPreview } from './usePdfFieldPreview';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
afterEach(() => vi.clearAllMocks());

const press = (key: string, target: Element = document.body, shiftKey = false) =>
  ({
    key,
    shiftKey,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    target,
    preventDefault: () => {},
  }) as unknown as KeyboardEvent<HTMLElement>;

describe('Preview fields', () => {
  it('is offered only while building', () => {
    const view = renderHook(({ building }) => usePdfFieldPreview(building), {
      initialProps: { building: false },
    });
    expect(view.result.current.actions[PREVIEW_FIELDS]).toBeUndefined();
    expect(view.result.current.onKey(press('p'))).toBe(false);
    view.rerender({ building: true });
    expect(view.result.current.actions[PREVIEW_FIELDS]).toMatchObject({ checked: false });
  });

  it('turns on and off by its item and P, checked as it is, and off by Escape', () => {
    const view = renderHook(() => usePdfFieldPreview(true));
    act(() => view.result.current.actions[PREVIEW_FIELDS]!.run());
    expect(view.result.current.previewing).toBe(true);
    expect(view.result.current.actions[PREVIEW_FIELDS]).toMatchObject({ checked: true });
    expect(debugLog).toHaveBeenCalledWith('[pdf] field-preview state=on');
    act(() => void view.result.current.onKey(press('P')));
    expect(view.result.current.previewing).toBe(false);
    act(() => void view.result.current.onKey(press('p')));
    act(() => void view.result.current.onKey(press('Escape')));
    expect(view.result.current.previewing).toBe(false);
    expect(debugLog).toHaveBeenLastCalledWith('[pdf] field-preview state=off');
  });

  it('leaves Escape and keys typed in a field alone', () => {
    const view = renderHook(() => usePdfFieldPreview(true));
    expect(view.result.current.onKey(press('Escape'))).toBe(false);
    expect(view.result.current.onKey(press('p', document.createElement('input')))).toBe(false);
    expect(view.result.current.onKey(press('P', document.body, true))).toBe(false);
  });

  it('ends when building is turned off, and stays off when it is on again', () => {
    const view = renderHook(({ building }) => usePdfFieldPreview(building), {
      initialProps: { building: true },
    });
    act(() => view.result.current.actions[PREVIEW_FIELDS]!.run());
    view.rerender({ building: false });
    expect(view.result.current.previewing).toBe(false);
    view.rerender({ building: true });
    expect(view.result.current.previewing).toBe(false);
  });
});
