// @vitest-environment jsdom
// The laser's trails on the canvas (docs/specs/008-canvas/laser-panel.md): ours first, then each present peer's on this
// tab. The hide-cursors vote (docs/specs/012-collaboration/session-tools.md) and presenting
// (docs/specs/012-collaboration/presentation-mode.md) withhold peers' trails, never ours.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import type { Participant } from '@/lib/identity';
import { useCanvasLaser } from './useCanvasLaser';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const p = (id: string): Participant => ({ id, name: id, color: '#123456', status: 'online' });
const self = p('me');
const peer = p('peer');

function coreWith(over: Record<string, unknown>): DocumentCore {
  return {
    activeId: 't1',
    selfParticipant: self,
    livePresence: [self, peer],
    localLaserTrail: [{ x: 3, y: 4, t: 1 }],
    remoteLaserTrails: new Map([['peer', { tabId: 't1', points: [{ x: 1, y: 2, t: 1 }] }]]),
    cursorsHidden: false,
    ...over,
  } as unknown as DocumentCore;
}

beforeEach(() => localStorage.clear());

describe('useCanvasLaser', () => {
  it('draws our trail, then a present peer’s on this tab', () => {
    const { laserTrailRows } = renderHook(() => useCanvasLaser(coreWith({}))).result.current;
    expect(laserTrailRows.map((r) => r.participantId)).toEqual(['me', 'peer']);
  });

  it('draws no peer on another tab, nor one who left', () => {
    const elsewhere = coreWith({
      remoteLaserTrails: new Map([['peer', { tabId: 't2', points: [{ x: 1, y: 2, t: 1 }] }]]),
    });
    expect(renderHook(() => useCanvasLaser(elsewhere)).result.current.laserTrailRows).toHaveLength(
      1,
    );
    const gone = coreWith({ livePresence: [self] });
    expect(renderHook(() => useCanvasLaser(gone)).result.current.laserTrailRows).toHaveLength(1);
  });

  it('withholds a peer’s trail while cursors are hidden, and keeps ours', () => {
    const { laserTrailRows } = renderHook(() => useCanvasLaser(coreWith({ cursorsHidden: true })))
      .result.current;
    expect(laserTrailRows.map((r) => r.participantId)).toEqual(['me']);
    expect(laserTrailRows[0]?.points).toEqual([{ x: 3, y: 4, t: 1 }]);
  });

  it('draws our trail in the pen just set', () => {
    const hook = renderHook(() => useCanvasLaser(coreWith({})));
    act(() => hook.result.current.onChangeLaserField('width', 'bold'));
    expect(hook.result.current.laserConfig.width).toBe('bold');
    expect(hook.result.current.laserTrailRows[0]?.config?.width).toBe('bold');
  });
});
