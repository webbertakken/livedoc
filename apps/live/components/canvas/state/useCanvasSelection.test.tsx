// @vitest-environment jsdom
// The selection's acts are the canvas state's (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's
// state"): a delete still asks the core's delete guard (a Sheet's, a board's) first, and click-to-connect, armed here,
// is what the drag completes.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Element, Tab } from '@livedoc/document';
import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import { useCanvasSelection } from './useCanvasSelection';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const box = (id: string, x: number) =>
  ({ id, type: 'shape', shape: 'square', x, y: 0, width: 20, height: 20 }) as Element;
const tab = { id: 't', name: 'T', elements: [box('a', 0), box('b', 100)] } as Tab;

function coreWith(guard: (ids: Set<string>) => Promise<unknown> | null) {
  const commitElements = vi.fn();
  const commitTabs = vi.fn();
  const elementDeleteGuard = vi.fn(guard);
  const core = {
    activeId: 't',
    activeTab: tab,
    activeTabLocked: false,
    alignmentGuidesRef: { current: true },
    applyFormatFromSource: vi.fn(),
    autoRebindArrowsRef: { current: true },
    cancelToCheckpoint: vi.fn(),
    commitElements,
    commitTabs,
    createBlocked: false,
    currentSelectionIds: () => new Set(['a']),
    dropIconElementOnShape: vi.fn(),
    editingId: null,
    editsBlocked: false,
    elementDeleteGuard,
    esBoard: false,
    formatSourceId: null,
    formatToolActive: false,
    isPinchingRef: { current: false },
    isReadOnly: false,
    layerInertIds: new Set(),
    layerLockedIds: new Set(),
    lockedByOther: () => false,
    markCheckpoint: vi.fn(),
    participant: { can: { move: true, resize: true } },
    plan: { dropPlanCardOnBoard: vi.fn() },
    readSelection: () => ({ selectedId: 'a', multiSelectedIds: new Set() }),
    setEditingId: vi.fn(),
    setFormatSourceId: vi.fn(),
    setMultiSelectedIds: vi.fn(),
    setSelectedId: vi.fn(),
    styleMemory: { styleNewElement: <T,>(el: T) => el },
    tick: vi.fn(),
    zoomRef: { current: 1 },
  } as unknown as DocumentCore;
  return { core, commitElements, commitTabs, elementDeleteGuard };
}

describe('useCanvasSelection', () => {
  it('deletes the selection once the core’s delete guard has nothing to ask', () => {
    const { core, commitElements, elementDeleteGuard } = coreWith(() => null);
    const hook = renderHook(() => useCanvasSelection(core));
    act(() => hook.result.current.deleteSelected());
    expect(elementDeleteGuard).toHaveBeenCalledWith(new Set(['a']));
    expect(commitElements).toHaveBeenCalledTimes(1);
  });

  it('waits on the core’s delete guard while it asks', () => {
    const { core, commitElements } = coreWith(() => new Promise(() => {}));
    const hook = renderHook(() => useCanvasSelection(core));
    act(() => hook.result.current.deleteSelected());
    expect(commitElements).not.toHaveBeenCalled();
  });

  it('holds the connect it arms until an element completes it', () => {
    const { core, commitTabs } = coreWith(() => null);
    const hook = renderHook(() => useCanvasSelection(core));
    act(() => hook.result.current.armConnect('a', 'to'));
    expect(hook.result.current.connectSourceId).toBe('a');
    act(() => hook.result.current.connectArrowTo('b'));
    expect(commitTabs).toHaveBeenCalledTimes(1);
    expect(hook.result.current.connectSourceId).toBeNull();
  });
});
