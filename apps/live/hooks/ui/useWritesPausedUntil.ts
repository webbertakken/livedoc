import { useSyncExternalStore } from 'react';
import { subscribeWritesPaused, writesPausedUntil } from '@/lib/writes-paused';

// When changes are taken again, while saving is paused (docs/specs/016-platform/written-rows.md "What a person reads").
export function useWritesPausedUntil(): number | null {
  return useSyncExternalStore(subscribeWritesPaused, writesPausedUntil, () => null);
}
