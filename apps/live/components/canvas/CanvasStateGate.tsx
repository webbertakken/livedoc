'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { useCanvasCodeModule } from '@/lib/canvas-code/useCanvasCodeModule';

// Where the canvas's state mounts (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): around
// the editor's pane, once the canvas's code is in and the document has a canvas tab. A document with a canvas tab
// waits for that code at the open, so it mounts with the first frame; the first canvas tab added to a document without
// one mounts it then, rebuilding the pane, and the last one deleted unmounts it. Split view's other pane sits outside.
const CanvasStateMountedContext = createContext(false);

/** Whether the canvas's state is mounted around this component: the canvas's code draws only then. */
export function useCanvasStateMounted(): boolean {
  return useContext(CanvasStateMountedContext);
}

export function CanvasStateGate({
  needsCanvas,
  children,
}: {
  needsCanvas: boolean;
  children: ReactNode;
}) {
  const module = useCanvasCodeModule();
  if (!module || !needsCanvas) return children;
  return (
    <module.CanvasStateProvider>
      <CanvasStateMountedContext.Provider value>{children}</CanvasStateMountedContext.Provider>
    </module.CanvasStateProvider>
  );
}
