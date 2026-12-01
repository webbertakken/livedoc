// @vitest-environment jsdom

import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

// What the canvas offers search (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): registered
// on mount and taken away on unmount; said to apply only while a canvas tab shows, and never run while a surface tab
// shows; each entry run as the canvas is when it runs.

let ctx: Record<string, unknown> = {};
vi.mock('@/app/document/[id]/EditorContext', () => ({ useEditorContext: () => ctx }));
vi.mock('@/hooks/persistence/useIsOfflineDocument', () => ({ useIsOfflineDocument: () => false }));
vi.mock('@/hooks/ui/useIsMobileViewport', () => ({ useIsMobileViewport: () => false }));
vi.mock('@/hooks/ui/useIconCatalogs', () => ({ useIconCatalogs: () => false }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const { useCanvasSearch } = await import('./useCanvasSearch');
const { canvasSearchNow, useCanvasSearchEntry } =
  await import('@/hooks/editor/canvas-search-registry');
const { createSelectionStore } = await import('@/lib/selection-store');
const { SelectionStoreProvider } = await import('@/hooks/canvas/useSelectionStore');

let store = createSelectionStore();
const wrapper = ({ children }: { children: ReactNode }) => (
  <SelectionStoreProvider store={store}>{children}</SelectionStoreProvider>
);

const DIAGRAM = { id: 't1', kind: 'diagram', elements: [] };
const TEXT = { id: 't2', kind: 'text-document', elements: [] };
const SHAPE = { id: 's', type: 'shape', shape: 'square', x: 0, y: 0, width: 10, height: 10 };

function editor(over: Record<string, unknown> = {}) {
  return {
    searchOpen: true,
    isReadOnly: false,
    can: { copyOut: true },
    canShareDocument: true,
    canConvertToText: () => false,
    documentId: 'd1',
    documentWorkbook: null,
    activeTab: DIAGRAM,
    editorMode: { mode: 'diagram', setMode: vi.fn(), canSwitch: true },
    canUndo: true,
    canRedo: false,
    zenMode: false,
    canvasTool: 'select',
    esBoard: false,
    photoImportAvailable: false,
    setCanvasTool: vi.fn(),
    addShape: vi.fn(),
    addImage: null,
    ...over,
  };
}

const core = () => ctx as unknown as Parameters<typeof useCanvasSearch>[0];
const mount = () => {
  store = createSelectionStore();
  return renderHook(() => useCanvasSearch(core()), { wrapper });
};
const ids = () => (canvasSearchNow()?.commands ?? []).map((c) => c.id);

describe('useCanvasSearch', () => {
  it('registers the canvas’s commands and adds on mount, and takes them away on unmount', () => {
    ctx = editor();
    const { unmount } = mount();
    expect(ids()).toContain('tool:pan');
    expect(ids()).toContain('fit-to-screen');
    expect(ids()).not.toContain('undo');
    expect(canvasSearchNow()?.paletteItems?.length).toBeGreaterThan(0);
    unmount();
    expect(canvasSearchNow()).toBeNull();
  });

  it('offers the selection commands once something is selected, while search is open', () => {
    ctx = editor();
    mount();
    expect(ids()).not.toContain('delete');
    act(() => store.setMultiSelectedIds(new Set(['a', 'b'])));
    expect(ids()).toContain('delete');
  });

  // docs/specs/007-editor/editor-modes.md: Draw mode has no format painter.
  it('follows the editor mode, not the tab', () => {
    ctx = editor({ editorMode: { mode: 'draw' }, activeTab: { ...DIAGRAM, elements: [SHAPE] } });
    mount();
    expect(ids()).not.toContain('tool:format');
    ctx = editor({ activeTab: { ...DIAGRAM, elements: [SHAPE] } });
    mount();
    expect(ids()).toContain('tool:format');
  });

  it('builds the adds only while search is open', () => {
    ctx = editor({ searchOpen: false });
    mount();
    expect(canvasSearchNow()?.paletteItems).toBeUndefined();
  });

  it('withholds a read-only session’s adds', () => {
    ctx = editor({ isReadOnly: true });
    mount();
    expect(canvasSearchNow()?.paletteItems).toBeUndefined();
  });

  it('does not apply on a surface tab: hidden, and never run there', () => {
    const setCanvasTool = vi.fn();
    const addShape = vi.fn();
    ctx = editor({ setCanvasTool, addShape });
    const { result, rerender } = renderHook(
      () => {
        useCanvasSearch(core());
        return useCanvasSearchEntry();
      },
      { wrapper },
    );
    const entry = result.current!;
    ctx = editor({ setCanvasTool, addShape, activeTab: TEXT });
    rerender();
    expect(result.current).toBeNull();
    entry.run({ kind: 'command', id: 'tool:pan' });
    entry.run({ kind: 'add', add: { type: 'shape', shapeKind: 'square' } });
    expect(setCanvasTool).not.toHaveBeenCalled();
    expect(addShape).not.toHaveBeenCalled();
  });

  it('runs an entry as the canvas is now', () => {
    const first = vi.fn();
    const second = vi.fn();
    ctx = editor({ setCanvasTool: first });
    const { rerender } = mount();
    ctx = editor({ setCanvasTool: second });
    rerender();
    canvasSearchNow()!.run({ kind: 'command', id: 'tool:pan' });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith('pan');
    const addShape = vi.fn();
    ctx = editor({ addShape });
    rerender();
    canvasSearchNow()!.run({ kind: 'add', add: { type: 'shape', shapeKind: 'square' } });
    expect(addShape).toHaveBeenCalledWith('square', expect.any(Object));
  });
});
