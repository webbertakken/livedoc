'use client';

// Whether the open tab is locked for this session (docs/specs/006-document/locked-tabs.md "In the editor"). A lock holds
// at once. An unlock made here counts once its save is in: until then the server still refuses what is written.
import { useEffect, useState } from 'react';

/** How often an unlock looks whether its save is in (ms, (default)). */
export const UNLOCK_SAVED_POLL_MS = 100;

export function useTabLock(
  tabId: string,
  locked: boolean,
  // Asked, not read: whether anything waits to be saved.
  hasUnsavedChanges: () => boolean,
): boolean {
  const [held, setHeld] = useState<string | null>(locked ? tabId : null);
  if (locked && held !== tabId) setHeld(tabId);
  const leaving = !locked && held !== null;
  useEffect(() => {
    if (!leaving) return undefined;
    const timer = window.setInterval(() => {
      if (!hasUnsavedChanges()) setHeld(null);
    }, UNLOCK_SAVED_POLL_MS);
    return () => window.clearInterval(timer);
  }, [leaving, hasUnsavedChanges]);
  return locked || held === tabId;
}
