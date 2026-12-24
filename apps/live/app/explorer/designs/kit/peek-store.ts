'use client';

// Which document is peeked (docs/specs/013-workspace/explorer-designs.md "Peek"): one at a time, on the page.
import { useSyncExternalStore } from 'react';
import { track } from '@/lib/telemetry';

let current: string | null = null;
const listeners = new Set<() => void>();

function set(id: string | null): void {
  current = id;
  for (const listener of listeners) listener();
}

export function openPeek(id: string): void {
  if (current === null) track('Explorer', 'Opened', 'Peek');
  set(id);
}

export const closePeek = () => set(null);

export function usePeeked(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
    () => null,
  );
}
