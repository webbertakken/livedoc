// Where the visibility legend stands in the window (docs/specs/006-document/offline-mode.md "The visibility legend"):
// beside its badge, on the side with the room, whole within the window's edges.

/** Fixed offsets in pixels: from the window's top, or from its bottom for a badge in the lower half. */
export type LegendPlace = { left: number } & ({ top: number } | { bottom: number });

// The legend's own w-[20rem] max-w-[calc(100vw-2rem)].
const WIDTH = 320;
const MARGIN = 16;

export function legendPlace(
  badge: { left: number; right: number; top: number; bottom: number },
  window: { width: number; height: number },
): LegendPlace {
  const width = Math.min(WIDTH, window.width - 2 * MARGIN);
  const centred = (badge.left + badge.right - width) / 2;
  const left = Math.max(MARGIN, Math.min(centred, window.width - MARGIN - width));
  return badge.top + badge.bottom > window.height
    ? { left, bottom: window.height - badge.top }
    : { left, top: badge.bottom };
}
