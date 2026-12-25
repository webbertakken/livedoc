// Each drawn design's code (docs/specs/013-workspace/explorer-designs.md "Choosing one"), apart from Classic's, which
// weighs what it weighed. What a design needs is asked for in one go, as the Explorer's own module loads: waiting for
// the account to settle first would cost the person who uses it a round trip.
import type { ComponentType } from 'react';
import type { DrawnDesign, ExplorerDesign } from './explorer-design';

export const loadDesignSurface = () => import('./DesignSurface').then((m) => m.DesignSurface);

export const DESIGN_CODE: Readonly<Record<DrawnDesign, () => Promise<ComponentType>>> = {
  daybook: () => import('./daybook/Daybook').then((m) => m.Daybook),
  columns: () => import('./columns/Columns').then((m) => m.Columns),
  index: () => import('./index/IndexDesign').then((m) => m.IndexDesign),
  lightbox: () => import('./lightbox/Lightbox').then((m) => m.Lightbox),
};

/** Asks for a design's code ahead of drawing it; a failure is the drawing's to report, when it asks again. */
export function fetchDesignCode(design: ExplorerDesign): void {
  if (design === 'classic') return;
  void loadDesignSurface().catch(() => {});
  void DESIGN_CODE[design]().catch(() => {});
}
