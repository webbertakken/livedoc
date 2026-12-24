'use client';

// The document the preview shows (docs/specs/013-workspace/explorer-designs.md "Columns"): one on the page, outside
// React's tree, so moving down a list redraws two rows and the preview, never the list.
import { useSyncExternalStore } from 'react';

let current: string | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function setActiveDocument(id: string | null): void {
  if (id === current) return;
  current = id;
  for (const listener of listeners) listener();
}

export function useActiveDocument(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
}

export function useIsActiveDocument(id: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => current === id,
    () => false,
  );
}
