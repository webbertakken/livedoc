'use client';

// The origin switch's rule and its place (docs/specs/013-workspace/explorer-designs.md "Whose work it is"): every
// document is the person's own by hand, one a tool made for them, or someone else's, never two of them.
import { useSyncExternalStore } from 'react';
import { isGeneratedSource } from '@livedoc/api-schema';
import { track } from '@/lib/telemetry';
import type { PaneDocument } from '../../views';
import { isInThisBrowser } from '@/lib/document-space';

export const ORIGINS = ['all', 'you', 'generated', 'others'] as const;
export type Origin = (typeof ORIGINS)[number];
export type DocumentOrigin = Exclude<Origin, 'all'>;

export const ORIGIN_LABELS: Readonly<Record<Origin, string>> = {
  all: 'All',
  you: 'By You',
  generated: 'Generated',
  others: 'Others',
};

type Owned = Pick<PaneDocument, 'ownerId' | 'shared' | 'source'>;

export function originOf(doc: Owned, viewerId: string): DocumentOrigin {
  if (doc.shared) return 'others';
  if (doc.ownerId !== viewerId && !isInThisBrowser(doc)) return 'others';
  return isGeneratedSource(doc.source) ? 'generated' : 'you';
}

export type OriginCounts = Readonly<Record<Origin, number>>;

export function countOrigins(docs: readonly Owned[], viewerId: string): OriginCounts {
  const counts = { all: docs.length, you: 0, generated: 0, others: 0 };
  for (const doc of docs) counts[originOf(doc, viewerId)] += 1;
  return counts;
}

export function ofOrigin<D extends Owned>(docs: readonly D[], origin: Origin, viewerId: string) {
  return origin === 'all' ? [...docs] : docs.filter((doc) => originOf(doc, viewerId) === origin);
}

// The switch is a view of the list, kept while the page is open: moving between places never resets it.
let current: Origin = 'all';
const listeners = new Set<() => void>();

export function setOrigin(origin: Origin): void {
  if (origin === current) return;
  track('Explorer', 'Selected', `Origin.${ORIGIN_LABELS[origin].replace(' ', '')}`);
  current = origin;
  for (const listener of listeners) listener();
}

export function useOrigin(): Origin {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
    () => 'all' as const,
  );
}
