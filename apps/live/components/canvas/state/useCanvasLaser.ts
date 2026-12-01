import { useMemo } from 'react';
import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import { useLaserConfig } from '@/hooks/canvas/useLaserConfig';
import { buildLaserTrailRows } from '@/lib/presence-rows';
import type { LaserPoint } from '@/lib/laser-buffer';

// No peer's trail while cursors are hidden: one empty map, so the rows' memo keeps its identity.
const NO_TRAILS = new Map<string, { tabId: string; points: LaserPoint[] }>();

// The laser pen on the canvas (docs/specs/008-canvas/laser-panel.md): this person's pen settings and the trails the
// LaserOverlay draws, theirs first, then each present peer's on this tab. The samples are the room's (the core keeps
// them); only the canvas draws them, so the rows and the pen live here. A pen set before the first canvas tab shows is
// read from this browser's storage as the provider mounts.
export function useCanvasLaser(core: DocumentCore) {
  const {
    localLaserTrail,
    remoteLaserTrails,
    livePresence,
    selfParticipant,
    activeId,
    cursorsHidden,
  } = core;
  const laserPen = useLaserConfig();
  const livePresenceById = useMemo(
    () => new Map(livePresence.map((p) => [p.id, p] as const)),
    [livePresence],
  );
  const laserTrailRows = useMemo(
    () =>
      buildLaserTrailRows({
        localLaserTrail,
        // Peers' trails drop out with their cursors; ours stays, so the laser still works as a pointer on our own
        // screen.
        remoteLaserTrails: cursorsHidden ? NO_TRAILS : remoteLaserTrails,
        livePresenceById,
        selfId: selfParticipant.id,
        selfColor: selfParticipant.color,
        activeId,
        selfLaserConfig: laserPen.config,
      }),
    [
      cursorsHidden,
      localLaserTrail,
      remoteLaserTrails,
      livePresenceById,
      selfParticipant.id,
      selfParticipant.color,
      activeId,
      laserPen.config,
    ],
  );
  return { laserConfig: laserPen.config, onChangeLaserField: laserPen.setField, laserTrailRows };
}
