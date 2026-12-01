'use client';

// What the canvas offers the tab strip's canvas menu (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's
// state"; docs/specs/008-canvas/canvas-and-palette.md "Clipboard"): the menu opened by right-clicking the empty canvas
// is drawn by the document's tab strip, the core's, so it reaches the canvas's Paste only through what the canvas state
// registers here while it is mounted: plain data and one typed callback. Nothing here imports the canvas.
import { useSyncExternalStore } from 'react';

export type CanvasMenuEntry = {
  /** Whether the in-app copy holds anything: the Paste row greys out when it does not. */
  canPaste: boolean;
  /** Pastes the in-app copy at a canvas point, or where a paste usually lands when null. */
  paste: (at: { x: number; y: number } | null) => void;
};

let current: CanvasMenuEntry | null = null;
const listeners = new Set<() => void>();

function publish(entry: CanvasMenuEntry | null): void {
  current = entry;
  for (const listener of listeners) listener();
}

/** Registers the canvas's entry; the release takes it away (only if it is still the one registered). */
export function registerCanvasMenu(entry: CanvasMenuEntry): () => void {
  publish(entry);
  return () => {
    if (current === entry) publish(null);
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function canvasMenuNow(): CanvasMenuEntry | null {
  return current;
}

/** The canvas's entry while the canvas state is mounted, else null, re-rendering when it changes. */
export function useCanvasMenuEntry(): CanvasMenuEntry | null {
  return useSyncExternalStore(subscribe, canvasMenuNow, () => null);
}
