'use client';

// Marks the document root with the design that draws the Explorer, so its palette reaches menus and dialogs as well
// (docs/specs/013-workspace/explorer-designs.md "Palettes"). Set before the first paint, gone with the Explorer: the
// editor that opens in its place wears its own colours.
import { useLayoutEffect } from 'react';
import type { DrawnDesign } from '../explorer-design';

export function useStage(design: DrawnDesign): void {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.explorerDesign = design;
    return () => {
      delete root.dataset.explorerDesign;
    };
  }, [design]);
}
