// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { EditorMode } from '@livedoc/document';
import type { CanvasTool } from '@/components/palette/palette.types';
import { useCanvasToolUpkeep, type CanvasToolUpkeepInput } from './useCanvasToolUpkeep';

// The canvas tool's upkeep, the canvas state's (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's
// state"): the tool a mode starts with (editor-modes.md), Slide Deck put down on a phone (presentation-mode.md), and
// the Format tool's boundary (canvas-and-palette.md). The tool itself is the core's.

let phone = false;
vi.mock('@/lib/responsive', async (actual) => ({
  ...(await actual<typeof import('@/lib/responsive')>()),
  isMobileViewportSync: () => phone,
}));
vi.mock('@/hooks/ui/useIsMobileViewport', () => ({ useIsMobileViewport: () => phone }));

function setup(mode: EditorMode, tool: CanvasTool, embedMode = false) {
  const state = { tool };
  const setCanvasToolUntracked = vi.fn((next: CanvasTool) => (state.tool = next));
  const setFormatSourceId = vi.fn();
  const input = (m: EditorMode): CanvasToolUpkeepInput => ({
    editorMode: { mode: m },
    canvasTool: state.tool,
    setCanvasToolUntracked,
    setFormatSourceId,
    embedMode,
  });
  const hook = renderHook((m: EditorMode) => useCanvasToolUpkeep(input(m)), {
    initialProps: mode,
  });
  return { state, setCanvasToolUntracked, setFormatSourceId, hook, input };
}

afterEach(() => {
  cleanup();
  phone = false;
});

describe('the canvas tool’s upkeep', () => {
  it('picks the tool a mode starts with when the mode changes, the first included', () => {
    const { state, hook } = setup('diagram', 'pan');
    expect(state.tool).toBe('select');
    hook.rerender('plan');
    expect(state.tool).toBe('pan');
  });

  it('starts an embed on Hand', () => {
    const { state } = setup('diagram', 'select', true);
    expect(state.tool).toBe('pan');
  });

  it('puts Eraser and Format down in Plan', () => {
    const { state, hook } = setup('plan', 'pan');
    state.tool = 'eraser';
    hook.rerender('plan');
    expect(state.tool).toBe('pan');
  });

  it('puts Slide Deck down on a phone', () => {
    phone = true;
    const { state, hook } = setup('diagram', 'pan');
    state.tool = 'slide-deck';
    hook.rerender('diagram');
    expect(state.tool).toBe('pan');
  });

  it('disarms the Format source across the tool’s boundary, and Done goes back to the tool before', () => {
    const { state, hook, setFormatSourceId } = setup('diagram', 'select');
    state.tool = 'laser';
    hook.rerender('diagram');
    state.tool = 'format';
    hook.rerender('diagram');
    expect(setFormatSourceId).toHaveBeenCalledWith(null);
    act(() => hook.result.current.exitFormatTool());
    expect(state.tool).toBe('laser');
  });
});
