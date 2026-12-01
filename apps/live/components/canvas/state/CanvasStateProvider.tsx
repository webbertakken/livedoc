'use client';

import { useEffect, useMemo, type ReactNode } from 'react';
import { noteOpenedContentDrawn } from '@/lib/open-path/opened-content';
import { useEditorContext } from '@/app/document/[id]/EditorContext';
import { debugLog } from '@/lib/debug-log';
import { CanvasStateContext } from './canvas-state-context';
import { useCanvasState } from './useCanvasState';

// The seam between the document core and the canvas (docs/specs/006-document/kinds-outside-the-canvas.md "The
// editor's state"): part of the canvas's code, mounted by CanvasStateGate at the first canvas tab shown in a visit, once
// that code is in, and kept for the visit, whichever tab shows. Nothing that writes the document or that others' view
// relies on lives here: until it mounts, nothing here runs.
export function CanvasStateProvider({ children }: { children: ReactNode }) {
  const core = useEditorContext();
  const canvas = useCanvasState(core);
  const value = useMemo(() => ({ ...core, ...canvas }), [core, canvas]);
  useEffect(() => {
    debugLog(`[canvas-state] mounted ms=${Math.round(performance.now())}`);
    // The board is drawn with it: what is fetched ahead may come now (lib/open-path/opened-content.ts).
    noteOpenedContentDrawn('canvas');
    return () => debugLog('[canvas-state] unmounted');
  }, []);
  return <CanvasStateContext.Provider value={value}>{children}</CanvasStateContext.Provider>;
}
