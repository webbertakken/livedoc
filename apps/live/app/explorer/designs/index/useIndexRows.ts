'use client';

// The Index's rows in the order shown, and the active one the keys move while the field keeps the caret
// (docs/specs/013-workspace/explorer-designs.md "Index").
import { useCallback, useMemo, useState } from 'react';
import { isGenerated } from '@/components/primitives/GeneratedPill';
import { assignAppLocation } from '@/lib/app-location';
import { hrefForDocument, ownerLabelFor } from '../../document-row-shared';
import { useExplorer } from '../../ExplorerContext';
import type { PaneDocument } from '../../views';
import { ORIGIN_LABELS, originOf } from '../kit/origin';
import { openPeek } from '../kit/peek-store';
import { usePlaceOf, type Place } from '../kit/places';
import type { DesignList } from '../kit/useDesignList';
import { textPx } from '../kit/text-size';
import { INDEX_ROW_PX } from './IndexTable';
import { nextSort, sortRows, type IndexColumn, type IndexSort } from './table';

export type IndexRow = {
  document: PaneDocument;
  place: string;
  maker: string;
  where: Place;
};

export type IndexRows = {
  rows: IndexRow[];
  documents: PaneDocument[];
  sort: IndexSort;
  sortBy: (column: IndexColumn) => void;
  active: IndexRow | undefined;
  setActive: (id: string) => void;
  /** Moves the active row and brings it into view. */
  move: (by: number) => void;
  openActive: (inNewTab: boolean) => void;
  peekActive: () => void;
};

export function useIndexRows(list: DesignList): IndexRows {
  const { ownerId, lens } = useExplorer();
  const viewerId = ownerId ?? '';
  const placeOf = usePlaceOf();
  const [sort, setSort] = useState<IndexSort>(null);
  const rows = useMemo(() => {
    const facts = list.documents.map((document): IndexRow => {
      const where = placeOf(document);
      const origin = originOf(document, viewerId);
      const maker = isGenerated(document)
        ? ORIGIN_LABELS.generated
        : origin === 'you'
          ? 'You'
          : document.team
            ? document.team.name
            : ownerLabelFor(document);
      return { document, where, place: where.label, maker };
    });
    return sortRows(facts, sort);
  }, [list.documents, placeOf, viewerId, sort]);
  const documents = useMemo(() => rows.map((r) => r.document), [rows]);

  // The best match is active while words are typed; otherwise the row last moved to, as long as it is listed.
  const [picked, setPicked] = useState<{ id: string; input: string } | null>(null);
  const at =
    picked && picked.input === lens.input ? rows.findIndex((r) => r.document.id === picked.id) : -1;
  const activeIndex = Math.max(0, at);
  const active = rows[activeIndex];
  const setActive = useCallback((id: string) => setPicked({ id, input: lens.input }), [lens.input]);
  const move = useCallback(
    (by: number) => {
      const next = Math.min(rows.length - 1, Math.max(0, activeIndex + by));
      const row = rows[next];
      if (!row) return;
      setActive(row.document.id);
      bringIntoView(next);
    },
    [rows, activeIndex, setActive],
  );
  return {
    rows,
    documents,
    sort,
    sortBy: useCallback((column) => setSort((s) => nextSort(s, column)), []),
    active,
    setActive,
    move,
    openActive: (inNewTab) => {
      if (!active) return;
      const href = hrefForDocument(active.document);
      if (inNewTab) window.open(href, '_blank', 'noopener');
      else assignAppLocation(href);
    },
    peekActive: () => active && openPeek(active.document.id),
  };
}

/** Rows are uniform, so where one stands is arithmetic, drawn or not. */
function bringIntoView(index: number): void {
  const table = document.querySelector('[data-index-rows]');
  if (!table) return;
  const rowPx = textPx(INDEX_ROW_PX);
  const top = table.getBoundingClientRect().top + index * rowPx;
  const header = 168;
  const floor = window.innerHeight - 24;
  if (top < header) window.scrollBy(0, top - header);
  else if (top + rowPx > floor) window.scrollBy(0, top + rowPx - floor);
}
