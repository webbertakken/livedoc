'use client';

import { useEffect, useMemo, type ReactNode } from 'react';
import { useEditorContext } from '@/app/document/[id]/EditorContext';
import { debugLog } from '@/lib/debug-log';
import { CanvasStateContext } from './canvas-state-context';
import { useCanvasState } from './useCanvasState';

// The seam between the document core and the canvas (docs/specs/006-document/kinds-outside-the-canvas.md "The
// editor's state"): part of the canvas's code, mounted by CanvasStateGate once that code is in and the document has a
// canvas tab, whichever tab shows, so the canvas's effects keep running under a surface tab.
export function CanvasStateProvider({ children }: { children: ReactNode }) {
  const core = useEditorContext();
  const canvas = useCanvasState(core);
  const value = useMemo(() => ({ ...core, ...canvas }), [core, canvas]);
  useEffect(() => {
    debugLog(`[canvas-state] mounted ms=${Math.round(performance.now())}`);
    return () => debugLog('[canvas-state] unmounted');
  }, []);
  return <CanvasStateContext.Provider value={value}>{children}</CanvasStateContext.Provider>;
}
