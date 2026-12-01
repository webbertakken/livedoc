// @vitest-environment jsdom

import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { act } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// The document's commands (docs/specs/007-editor/command-palette.md; docs/specs/006-document/kinds-outside-the-canvas.md
// "The editor's state"): the core's, on every tab. The catalogue follows the editor's state, a command runs the
// editor's action as it is when it runs, and none of the canvas's commands is among them.

let ctx: Record<string, unknown> = {};
vi.mock('@/app/document/[id]/EditorContext', () => ({ useEditorContext: () => ctx }));
vi.mock('@/hooks/persistence/useIsOfflineDocument', () => ({ useIsOfflineDocument: () => false }));
vi.mock('@/hooks/ui/useIsMobileViewport', () => ({ useIsMobileViewport: () => false }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const { useDocumentCommands } = await import('./useDocumentCommands');
const { createSelectionStore } = await import('@/lib/selection-store');
const { SelectionStoreProvider } = await import('@/hooks/canvas/useSelectionStore');

// The commands read the selection from the store while search is open.
let store = createSelectionStore();
const wrapper = ({ children }: { children: ReactNode }) => (
  <SelectionStoreProvider store={store}>{children}</SelectionStoreProvider>
);
const run = (open = true) => {
  store = createSelectionStore();
  return renderHook(() => useDocumentCommands(open), { wrapper });
};

function editor(over: Record<string, unknown> = {}) {
  return {
    isReadOnly: false,
    can: { copyOut: true },
    canShareDocument: true,
    canCombine: () => false,
    canConvertToText: () => false,
    convertToText: vi.fn(),
    combineSelected: vi.fn(),
    documentId: 'd1',
    activeTab: { id: 't1', elements: [] },
    editorMode: { mode: 'diagram', setMode: vi.fn(), canSwitch: true },
    canUndo: true,
    canRedo: false,
    zenMode: false,
    canvasTool: 'select',
    esBoard: false,
    photoImportAvailable: false,
    undo: vi.fn(),
    redo: vi.fn(),
    ...over,
  };
}

const ids = (items: { id: string }[] | undefined) => (items ?? []).map((i) => i.id);

describe('useDocumentCommands', () => {
  it('offers none of the canvas’s commands, selection or not', () => {
    ctx = editor();
    const { result } = run();
    act(() => store.setMultiSelectedIds(new Set(['a', 'b'])));
    const offered = ids(result.current.items);
    expect(offered).toEqual(expect.arrayContaining(['undo', 'create-tab', 'settings', 'zen']));
    expect(
      offered.filter((id) => id.startsWith('tool:') || id === 'delete' || id === 'fit-to-screen'),
    ).toEqual([]);
  });

  it('runs only its own commands', () => {
    ctx = editor();
    const { result } = run();
    expect(result.current.run('delete')).toBe(false);
    expect(result.current.run('tool:pan')).toBe(false);
  });

  it('keeps the catalogue rank, so the canvas’s commands merge back into one order', () => {
    ctx = editor();
    const ranks = run().result.current.items.map((item) => item.rank);
    expect(ranks).toEqual([...ranks].sort((x, y) => x - y));
  });

  it('does not follow the selection while search is closed', () => {
    ctx = editor();
    let renders = 0;
    store = createSelectionStore();
    renderHook(
      () => {
        renders += 1;
        return useDocumentCommands(false);
      },
      { wrapper },
    );
    const before = renders;
    act(() => store.setSelectedId('a'));
    expect(renders).toBe(before);
  });

  it('offers Undo only while there is something to undo', () => {
    ctx = editor();
    const { result, rerender } = run();
    expect(ids(result.current.items)).toContain('undo');
    ctx = editor({ canUndo: false });
    rerender();
    expect(ids(result.current.items)).not.toContain('undo');
  });

  it('keeps the catalogue while only the handlers change', () => {
    ctx = editor();
    const { result, rerender } = run();
    const first = result.current.items;
    ctx = editor({ undo: vi.fn() });
    rerender();
    expect(result.current.items).toBe(first);
  });

  it('runs the editor action as it is now', () => {
    const first = vi.fn();
    const second = vi.fn();
    ctx = editor({ undo: first });
    const { result, rerender } = run();
    ctx = editor({ undo: second });
    rerender();
    expect(result.current.run('undo')).toBe(true);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
