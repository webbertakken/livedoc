'use client';

// A page's tab order while fields are built (docs/specs/035-pdf-documents/building-fields.md "Tab order and
// calculation order"): Format > Tab order ▸ Order by rows, columns or structure sets the order of the page the
// selection is on, else the page in view, one step of undo, checked as that page has it; Show tab order and ⇧N show
// each field's number in its page's order on its box, and hide them again. Offered while building.
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import type * as Y from 'yjs';
import {
  PdfChange,
  PdfLiveChanges,
  type PageName,
  type PdfChange as PdfChangeType,
  type PdfTabOrderSet,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { SHOW_TAB_ORDER } from './pdf-menus';

/** Format > Tab order's items, by the order each sets. */
export const TAB_ORDER_ITEMS: Readonly<Record<string, PdfTabOrderSet>> = {
  'tab-order-order-by-rows': 'rows',
  'tab-order-order-by-columns': 'columns',
  'tab-order-order-by-structure': 'structure',
};

/** The key that shows and hides the tab order while building (keyboard-shortcuts.md "Building fields"). */
export const SHOW_TAB_ORDER_KEY = 'N';

const NO_TABS: ReadonlyMap<PageName, PdfTabOrderSet> = new Map();

/** Whether a key was pressed in a side panel or a field typed in. */
const inPanel = (event: KeyboardEvent<HTMLElement>): boolean =>
  event.target instanceof Element &&
  event.target.closest('aside[data-region], input, textarea, select') !== null;

export function usePdfFieldTabOrder({
  doc,
  building,
  page,
  index,
  write,
}: {
  doc: Y.Doc | null;
  // Whether fields are being built now.
  building: boolean;
  // The page the order is set on: the selection's, else the one in view; its index from 0.
  page: PageName | null;
  index: number;
  write: (page: PageName, at: number, changes: readonly PdfChangeType[]) => boolean;
}): {
  actions: OfficeActions;
  // Whether each field's number in its page's tab order shows on its box.
  numbered: boolean;
  onKey: (event: KeyboardEvent<HTMLElement>) => boolean;
} {
  const [read, setRead] = useState<{ doc: Y.Doc | null; tabs: typeof NO_TABS }>({
    doc: null,
    tabs: NO_TABS,
  });
  const [shown, setShown] = useState(false);

  // Each page's order set, as it changes, whoever set it.
  useEffect(() => {
    if (!doc) return;
    const reread = () => setRead({ doc, tabs: PdfLiveChanges.pageTabs(doc) });
    reread();
    const root = doc.getMap('pages');
    root.observeDeep(reread);
    return () => root.unobserveDeep(reread);
  }, [doc]);
  const tabs = read.doc === doc ? read.tabs : NO_TABS;
  const current = page ? (tabs.get(page) ?? null) : null;

  const set = useCallback(
    (order: PdfTabOrderSet) => {
      if (!doc || !page) return;
      const held = doc.getMap<{ toJSON: () => object }>('pages').get(page)?.toJSON() ?? null;
      const change = PdfChange.setPageTabs(page, held, order);
      if (!change || !write(page, index, [change])) return;
      track('Pdf', 'Reordered', 'TabOrder');
      debugLog(`[pdf] tab-order-set by=${order} page=${index + 1}`);
    },
    [doc, page, index, write],
  );

  const toggle = useCallback(() => {
    setShown((was) => {
      debugLog(`[pdf] tab-order-shown state=${was ? 'off' : 'on'}`);
      return !was;
    });
  }, []);

  const actions = useMemo(
    (): OfficeActions =>
      building && page
        ? {
            ...Object.fromEntries(
              Object.entries(TAB_ORDER_ITEMS).map(([id, order]) => [
                id,
                { run: () => set(order), checked: current === order },
              ]),
            ),
            [SHOW_TAB_ORDER]: { run: toggle, checked: shown },
          }
        : {},
    [building, page, current, set, toggle, shown],
  );

  const onKey = (event: KeyboardEvent<HTMLElement>): boolean => {
    if (!building || event.key !== SHOW_TAB_ORDER_KEY || !event.shiftKey || inPanel(event))
      return false;
    event.preventDefault();
    toggle();
    return true;
  };

  return { actions, numbered: building && shown, onKey };
}
