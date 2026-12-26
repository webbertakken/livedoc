'use client';

import { useSyncExternalStore } from 'react';
import {
  deletingBrowser,
  subscribeDeletingBrowser,
  type DeletingBrowser,
} from '@/lib/browser-storage/unvisited-deletion';
import { thisBrowserDescription } from '@/lib/this-browser-words';

const NONE = () => null;

/** The browser that deletes this site's documents unvisited, null where they stay (and in the exported page). */
export function useDeletingBrowser(): DeletingBrowser | null {
  return useSyncExternalStore(subscribeDeletingBrowser, deletingBrowser, NONE);
}

/** What a document in This Browser says of itself, in this browser. */
export function useThisBrowserDescription(): string {
  return thisBrowserDescription(useDeletingBrowser());
}
