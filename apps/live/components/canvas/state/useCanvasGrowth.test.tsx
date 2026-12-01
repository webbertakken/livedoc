// @vitest-environment jsdom
// docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state", Growth: growth is the canvas state's, and
// the core's commit lays a chart out again only through the settle the canvas state registers while mounted.
import { createFlowchartStart, type Element, type Tab } from '@livedoc/document';
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import { settleCharts } from '@/hooks/editor/chart-settle-registry';
import { useCanvasGrowth } from './useCanvasGrowth';

const debugLog = vi.fn<(...a: unknown[]) => void>();
vi.mock('@/lib/debug-log', () => ({ debugLog: (...a: unknown[]) => debugLog(...a) }));

afterEach(() => debugLog.mockClear());

const start = createFlowchartStart(0, 0) as Element;
const tab = { id: 't1', name: 'Flow', elements: [start] } as unknown as Tab;
const core = {
  activeId: 't1',
  activeTab: tab,
  commitTabs: vi.fn(),
  createBlocked: false,
  structureCreateBlocked: false,
  participant: { participating: false, can: { addContent: true } },
  scrollIntoView: vi.fn(),
  setEditingId: vi.fn(),
  setSelectedId: vi.fn(),
} as unknown as DocumentCore;

describe('useCanvasGrowth', () => {
  it('offers growth on a chart’s step', () => {
    const { result, unmount } = renderHook(() => useCanvasGrowth(core));
    expect(result.current.canGrowMindNode(start.id)).toBe(true);
    expect(result.current.canGrowMindNode('missing')).toBe(false);
    expect(result.current.mindOutline.canEdit(start.id)).toBe(false);
    unmount();
  });

  it('registers the chart settle with the core’s commit while mounted, and takes it away on unmount', () => {
    const { unmount } = renderHook(() => useCanvasGrowth(core));
    const locked = () => new Set<string>();
    settleCharts('t1', [], [start], locked);
    expect(debugLog).not.toHaveBeenCalledWith('[canvas-state] chart settle absent tab=t1');
    unmount();
    settleCharts('t1', [], [start], locked);
    expect(debugLog).toHaveBeenCalledWith('[canvas-state] chart settle absent tab=t1');
  });
});
