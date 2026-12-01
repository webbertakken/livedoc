'use client';

// What the canvas offers search and the command palette (docs/specs/006-document/kinds-outside-the-canvas.md "The
// editor's state"): the canvas state registers its commands and its "Add to canvas" results here, as plain data and a
// callback, while it is mounted; the search panel, the core's, lists them only while the entry applies (a canvas tab
// shows) and runs them only through the entry. Nothing here imports the canvas: the core can list and run what the
// canvas registered, never name a canvas act.
import { useSyncExternalStore } from 'react';
import type { RankedCommandItem } from '@/lib/editor-commands';
import type { PaletteSearchItem } from '@/lib/search';

export type CanvasSearchEntry = {
  /** Whether the canvas's entries apply now: a canvas tab shows. Off, they are hidden and never run. */
  applies: boolean;
  /** The canvas's commands, each with its rank in the whole catalogue. */
  commands: readonly RankedCommandItem[];
  /** The palette's adds, for "Add to canvas"; undefined where the person may not add (a read-only session). */
  paletteItems: readonly PaletteSearchItem[] | undefined;
  /** Runs a registered command or add, as the canvas is when it runs. */
  run: (choice: CanvasSearchChoice) => void;
};

export type CanvasSearchChoice =
  { kind: 'command'; id: string } | { kind: 'add'; add: PaletteSearchItem['add'] };

let current: CanvasSearchEntry | null = null;
const listeners = new Set<() => void>();

function publish(entry: CanvasSearchEntry | null): void {
  current = entry;
  for (const listener of listeners) listener();
}

/** Registers the canvas's entry; the release takes it away (only if it is still the one registered). */
export function registerCanvasSearch(entry: CanvasSearchEntry): () => void {
  publish(entry);
  return () => {
    if (current === entry) publish(null);
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The canvas's entry when it applies now, else null: what search may list and run. */
export function canvasSearchNow(): CanvasSearchEntry | null {
  return current?.applies ? current : null;
}

/** The canvas's entry while it applies, re-rendering when it changes. */
export function useCanvasSearchEntry(): CanvasSearchEntry | null {
  return useSyncExternalStore(subscribe, canvasSearchNow, () => null);
}
