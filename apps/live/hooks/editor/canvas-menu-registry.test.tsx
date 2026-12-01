// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { registerCanvasMenu, useCanvasMenuEntry } from './canvas-menu-registry';

// The tab strip's canvas menu reaches the canvas's Paste only through what the canvas state registers
// (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state").
describe('canvas-menu-registry', () => {
  it('offers nothing until the canvas registers, and follows its entry', () => {
    const hook = renderHook(() => useCanvasMenuEntry());
    expect(hook.result.current).toBeNull();
    const paste = vi.fn();
    let release = () => {};
    act(() => {
      release = registerCanvasMenu({ canPaste: true, paste });
    });
    expect(hook.result.current?.canPaste).toBe(true);
    hook.result.current?.paste({ x: 1, y: 2 });
    expect(paste).toHaveBeenCalledWith({ x: 1, y: 2 });
    act(() => release());
    expect(hook.result.current).toBeNull();
  });

  it('keeps a newer entry when an older one is released', () => {
    const hook = renderHook(() => useCanvasMenuEntry());
    let releaseOld = () => {};
    let releaseNew = () => {};
    act(() => {
      releaseOld = registerCanvasMenu({ canPaste: false, paste: vi.fn() });
      releaseNew = registerCanvasMenu({ canPaste: true, paste: vi.fn() });
    });
    act(() => releaseOld());
    expect(hook.result.current?.canPaste).toBe(true);
    act(() => releaseNew());
  });
});
