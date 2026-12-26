// @vitest-environment jsdom
// Drawing is the canvas state's (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): the armed
// draw, the palette's adds and the dock live here, the core only learns how to put a draw down (a template chosen)
// and keeps click-to-connect's armed source, which the drag reads.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Element, Tab } from '@livedoc/document';
import type { SelectionEditor } from './useCanvasSelection';
import { useCanvasDrawing } from './useCanvasDrawing';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn(), titleCaseType: (s: string) => s }));

const box = {
  id: 's',
  type: 'shape',
  shape: 'square',
  x: 0,
  y: 0,
  width: 20,
  height: 20,
} as Element;
const tab = { id: 't', name: 'T', elements: [box] } as Tab;

function coreWith(selectedId: string | null) {
  const released = vi.fn();
  const registerDrawCancel = vi.fn((_cancel: () => void) => released);
  const armConnect = vi.fn();
  const core = {
    activeId: 't',
    activeTab: tab,
    addBoxed: vi.fn(),
    addBoxedAt: vi.fn(),
    aiCapable: false,
    aiProviders: {},
    armConnect,
    canvasTool: 'select',
    commitElements: vi.fn(),
    commitTabs: vi.fn(),
    createBlocked: false,
    currentSelectionIds: () => (selectedId ? [selectedId] : []),
    drawMode: false,
    editingId: null,
    embedMode: false,
    isReadOnly: false,
    layerInertIds: new Set(),
    layerLockedIds: new Set(),
    participant: { can: { contexts: true } },
    placePaletteCard: vi.fn(),
    planSpreadsheets: { make: vi.fn() },
    readSelection: () => ({ selectedId, multiSelectedIds: new Set() }),
    registerDrawCancel,
    selectCanvasTool: vi.fn(),
    selfParticipant: { id: 'me' },
    setCanvasToolUntracked: vi.fn(),
    setEditingId: vi.fn(),
    setMultiSelectedIds: vi.fn(),
    setSelectedId: vi.fn(),
    setUserPreferences: vi.fn(),
    structureBlocked: false,
    structureCreateBlocked: false,
    styleMemory: { styleNewElement: <T,>(el: T) => el },
    toast: { info: vi.fn(), error: vi.fn() },
    userPreferences: {},
    zoomRef: { current: 1 },
  } as unknown as SelectionEditor;
  return { core, registerDrawCancel, released, armConnect };
}

describe('useCanvasDrawing', () => {
  it('registers how to put an armed draw down, and takes it away on unmount', () => {
    const { core, registerDrawCancel, released } = coreWith(null);
    const hook = renderHook(() => useCanvasDrawing(core));
    act(() => hook.result.current.addShape('square'));
    expect(hook.result.current.pendingDraw).not.toBeNull();
    const [[putDown]] = registerDrawCancel.mock.calls as [[() => void]];
    act(() => putDown());
    expect(hook.result.current.pendingDraw).toBeNull();
    hook.unmount();
    expect(released).toHaveBeenCalledTimes(1);
  });

  it('arms the core’s connect from a selected shape on Arrow', () => {
    const { core, armConnect } = coreWith('s');
    const hook = renderHook(() => useCanvasDrawing(core));
    act(() => hook.result.current.addArrow('none'));
    expect(armConnect).toHaveBeenCalledWith('s', 'none');
    expect(hook.result.current.pendingDraw).toBeNull();
  });

  it('arms a draw-to-place arrow with nothing selected', () => {
    const { core, armConnect } = coreWith(null);
    const hook = renderHook(() => useCanvasDrawing(core));
    act(() => hook.result.current.addArrow());
    expect(armConnect).not.toHaveBeenCalled();
    expect(hook.result.current.pendingDraw).toMatchObject({ type: 'arrow', ends: 'to' });
  });
});
