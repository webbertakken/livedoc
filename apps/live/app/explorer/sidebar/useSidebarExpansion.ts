import { useCallback, useEffect, useState } from 'react';
import type { SelectedNode } from '../views';
import { initialExpanded, isLibraryView, LIBRARY_EXPAND_KEY } from './sidebar-structure';

// Which sidebar rows are open (docs/specs/013-workspace/explorer-structure.md#expansion): every space starts closed,
// and what the person opens stays open in this browser. One set, shared by the desktop sidebar and the mobile drawer.
export const EXPANDED_STORAGE_KEY = 'livedoc:v2:explorer-expanded';
/** More open rows than anyone keeps: what is stored never grows with folders long gone. */
const EXPANDED_KEPT = 200;

function storedExpanded(): string[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(EXPANDED_STORAGE_KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter((key) => typeof key === 'string') : [];
  } catch (error) {
    console.warn('[explorer-sidebar] open rows not readable', error);
    return [];
  }
}

export function useSidebarExpansion(selected: SelectedNode) {
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set([...storedExpanded(), ...initialExpanded(selected)]),
  );
  const [seenKind, setSeenKind] = useState(selected.kind);

  // Adjusted during render rather than in an effect, so the row is open in
  // the same paint that lands on the page.
  if (seenKind !== selected.kind) {
    setSeenKind(selected.kind);
    if (isLibraryView(selected.kind) && !expanded.has(LIBRARY_EXPAND_KEY))
      setExpanded(new Set(expanded).add(LIBRARY_EXPAND_KEY));
  }

  useEffect(() => {
    try {
      const kept = [...expanded].slice(-EXPANDED_KEPT);
      window.localStorage.setItem(EXPANDED_STORAGE_KEY, JSON.stringify(kept));
    } catch (error) {
      console.warn('[explorer-sidebar] open rows not kept', error);
    }
  }, [expanded]);

  // Open a row (no-op when it already is): a new folder's parent.
  const expand = useCallback((key: string) => {
    setExpanded((prev) => (prev.has(key) ? prev : new Set(prev).add(key)));
  }, []);

  const toggleExpand = useCallback((key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  return { expanded, expand, toggleExpand };
}
