'use client';

// True once `wanted` has held through a painted frame, false in the very render that stops wanting. What it mounts
// comes in a task of its own, after the frame showing the change that brought it (docs/specs/008-canvas/
// canvas-performance.md "The Quick style panel arrives a frame after what it styles").

import { useEffect, useState } from 'react';

export function useAfterPaint(wanted: boolean): boolean {
  const [painted, setPainted] = useState(false);
  useEffect(() => {
    if (!wanted) return;
    // A frame's callbacks run before it paints; a timeout set from one runs after.
    let timer: number | undefined;
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() => setPainted(true));
    });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      setPainted(false);
    };
  }, [wanted]);
  return wanted && painted;
}
