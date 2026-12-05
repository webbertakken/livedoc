// A person's choice among a few words, kept in their browser and read by every part that draws by it (the formula
// bar's D801, View › Comments' D802, the function help card's D131): read once, written on each change, and heard by
// React through `useSyncExternalStore`. A blocked write keeps the choice for this page only.
import { useSyncExternalStore } from 'react';
import { createListeners } from '@/lib/listeners';
import { readLocalStorageSafe, writeLocalStorageSafe } from '@/lib/local-storage-safe';

export type BrowserChoice<T extends string> = {
  read: () => T;
  set: (value: T) => void;
  use: () => T;
  /** For tests: forget the choice read so far. */
  reset: () => void;
};

export function browserChoice<T extends string>(
  key: string,
  values: readonly T[],
  fallback: T,
): BrowserChoice<T> {
  let current: T | null = null;
  const listeners = createListeners();
  const read = () => {
    if (current === null) {
      const stored = readLocalStorageSafe(key);
      current = values.find((v) => v === stored) ?? fallback;
    }
    return current;
  };
  return {
    read,
    set: (value) => {
      current = value;
      writeLocalStorageSafe(key, value);
      listeners.notify();
    },
    use: () => useSyncExternalStore(listeners.subscribe, read, () => fallback),
    reset: () => {
      current = null;
    },
  };
}
