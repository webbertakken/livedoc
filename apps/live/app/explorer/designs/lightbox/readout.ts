'use client';

// The document the readout names (docs/specs/013-workspace/explorer-designs.md "Lightbox"): the one under the pointer or
// the focus, kept outside the wall's own rendering.
import { useSyncExternalStore } from 'react';

let current: string | null = null;
const listeners = new Set<() => void>();

export function readOut(id: string | null): void {
  if (id === current) return;
  current = id;
  for (const listener of listeners) listener();
}

export function useReadOut(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
    () => null,
  );
}
