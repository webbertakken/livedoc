// Each design's code (docs/specs/013-workspace/explorer-designs.md "Choosing one"). The default comes with the page
// (DesignSurface.tsx); every other one is asked for in one go, as the shell mounts: waiting for the account to settle
// first would cost the person who uses it a round trip.
import type { ComponentType } from 'react';
import type { DEFAULT_DESIGN, DrawnDesign, ExplorerDesign } from './explorer-design';

export const loadClassicFrame = () => import('../ClassicFrame').then((m) => m.ClassicFrame);
export const loadClassicPane = () => import('../ClassicPane').then((m) => m.ClassicPane);

export const DESIGN_CODE: Readonly<
  Record<Exclude<DrawnDesign, typeof DEFAULT_DESIGN>, () => Promise<ComponentType>>
> = {
  daybook: () => import('./daybook/Daybook').then((m) => m.Daybook),
  index: () => import('./index/IndexDesign').then((m) => m.IndexDesign),
  lightbox: () => import('./lightbox/Lightbox').then((m) => m.Lightbox),
};

const ASKED_FOR: Readonly<Record<ExplorerDesign, readonly (() => Promise<unknown>)[]>> = {
  split: [],
  classic: [loadClassicFrame, loadClassicPane],
  daybook: [DESIGN_CODE.daybook],
  index: [DESIGN_CODE.index],
  lightbox: [DESIGN_CODE.lightbox],
};

/** Asks for a design's code ahead of drawing it; a failure is the drawing's to report, when it asks again. */
export function fetchDesignCode(design: ExplorerDesign): void {
  for (const load of ASKED_FOR[design]) void load().catch(() => {});
}
