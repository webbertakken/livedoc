'use client';

// Each document's entry props, the same object until something the entry shows changes
// (docs/specs/013-workspace/explorer-designs.md "Shared rules"): a memo'd row then redraws for itself alone, where one
// press used to redraw every row a list had drawn.
import { useCallback, useState } from 'react';
import { useLatest } from '@/hooks/ui/useLatest';
import { documentEntryPropsFor, type DocumentEntryProps } from '../../explorer-view-props';
import type { PaneModel } from '../../usePaneModel';
import type { PaneDocument } from '../../views';

type View = PaneModel['documentViewProps'];
type Handler = (...args: unknown[]) => unknown;

const isData = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** Whether two entries show the same: what they do is asked for when it is done, so their handlers never differ. */
export function showsTheSame(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a === 'function' && typeof b === 'function') return true;
  if (!isData(a) || !isData(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && showsTheSame(a[key], b[key]))
  );
}

/** `props` with every handler reading its newest self as it runs, so an entry kept from an earlier draw does today's. */
export function withNewestHandlers<T extends object>(props: T, newest: () => T): T {
  return Object.fromEntries(
    Object.entries(props).map(([key, value]) => [
      key,
      typeof value === 'function'
        ? (...args: unknown[]) => (newest()[key as keyof T] as Handler | undefined)?.(...args)
        : value,
    ]),
  ) as T;
}

function keptEntry(
  kept: Map<string, DocumentEntryProps>,
  view: View,
  newestView: () => View,
  document: PaneDocument,
): DocumentEntryProps {
  const entry = documentEntryPropsFor(view, document);
  const before = kept.get(document.id);
  if (before && showsTheSame(before, entry)) return before;
  const newest = () => documentEntryPropsFor(newestView(), document);
  const { selection } = entry;
  const stable = {
    ...withNewestHandlers(entry, newest),
    ...(selection
      ? { selection: withNewestHandlers(selection, () => newest().selection ?? selection) }
      : {}),
  };
  kept.set(document.id, stable);
  return stable;
}

export function useEntries(view: View): (document: PaneDocument) => DocumentEntryProps {
  const [kept] = useState(() => new Map<string, DocumentEntryProps>());
  const latest = useLatest(view);
  return useCallback(
    (document) => keptEntry(kept, view, () => latest.current, document),
    [kept, view, latest],
  );
}
