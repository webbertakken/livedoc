'use client';

// A canvas's pixels given up as it unmounts (docs/specs/035-pdf-documents/reading-surface.md "The pages": memory is
// bounded): a canvas no longer shown still holds its pixels until it is collected, which on a long scroll is hundreds
// of megabytes at once, so a page or a tile leaving sets its canvas to no size. React lets go of the ref before the
// effect's clean-up runs, so the element is held from when it mounted.
import { useEffect, type RefObject } from 'react';

export function useCanvasRelease(canvas: RefObject<HTMLCanvasElement | null>): void {
  useEffect(() => {
    const element = canvas.current;
    return () => {
      if (element) element.width = element.height = 0;
    };
  }, [canvas]);
}
