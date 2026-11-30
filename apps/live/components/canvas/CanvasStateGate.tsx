'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { useCanvasCodeModule } from '@/lib/canvas-code/useCanvasCodeModule';

// Where the canvas's state mounts (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): around
// the editor's pane, once the canvas's code is in and a canvas tab has shown in this visit to the document, and then
// for the rest of the visit, whichever tab shows. A document opened on a canvas tab mounts it with the first frame;
// one opened on a surface tab mounts it at the switch to its first canvas tab, rebuilding the pane, which that switch
// changes anyway. Split view's other pane sits outside, untouched.
const CanvasStateMountedContext = createContext(false);

/** Whether the canvas's state is mounted around this component: the canvas's code draws only then. */
export function useCanvasStateMounted(): boolean {
  return useContext(CanvasStateMountedContext);
}

export function CanvasStateGate({
  visit,
  canvasShown,
  children,
}: {
  /** The document visited: another one starts afresh. */
  visit: string | null;
  /** Whether the tab shown now is a canvas tab. */
  canvasShown: boolean;
  children: ReactNode;
}) {
  const module = useCanvasCodeModule();
  // Latched on the first canvas tab shown in this visit (state adjusted during render, so the mount lands with the
  // switch: docs/specs/003-system-architecture/react-state-and-effects.md).
  const [shownIn, setShownIn] = useState<{ visit: string | null } | null>(
    canvasShown ? { visit } : null,
  );
  if (canvasShown && (shownIn === null || shownIn.visit !== visit)) setShownIn({ visit });
  if (!module || shownIn === null || shownIn.visit !== visit) return children;
  return (
    <module.CanvasStateProvider>
      <CanvasStateMountedContext.Provider value>{children}</CanvasStateMountedContext.Provider>
    </module.CanvasStateProvider>
  );
}
