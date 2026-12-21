'use client';

// The calculation order while fields are built (docs/specs/035-pdf-documents/building-fields.md "Tab order and
// calculation order"): the Fields panel's More ▸ Calculation order lists every calculated field in the order it
// calculates, each moved up or down one step of undo, a calculation reading a field calculated later flagged. The
// engine says which fields calculate, in the order the pages shown hold; the order set in the live changes comes first,
// so a move shows at once, whoever made it.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type * as Y from 'yjs';
import {
  CALCULATION_ORDER_ENTRY,
  FieldCalculationOrder,
  PdfChange,
  PdfLiveChanges,
  type CalculatedField,
  type CalculationMove,
  type PageField,
  type PageName,
  type PdfChange as PdfChangeType,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';

/** A calculated field in the order, by its full name; `later`, the first field it reads that calculates after it. */
export type PdfCalculationRow = { readonly name: string; readonly later: string | null };

export type PdfCalculationOrder = {
  // Whether the Fields panel shows the calculation order in place of every field.
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  // Every calculated field in the order it calculates; null while read.
  readonly rows: readonly PdfCalculationRow[] | null;
  readonly can: (name: string, way: CalculationMove) => boolean;
  readonly move: (name: string, way: CalculationMove) => void;
};

export function usePdfCalculationOrder({
  engine,
  doc,
  building,
  pages,
  fields,
  write,
}: {
  engine: Pick<PdfEngine, 'calculationOrder'> | null;
  doc: Y.Doc | null;
  // Whether fields are being built now: the order is offered only then.
  building: boolean;
  pages: readonly { readonly name: PageName }[];
  // Every page's fields as read: the order is read again as they change, and a move is a step on its field's page.
  fields: readonly (readonly PageField[])[] | null;
  write: (page: PageName, at: number, changes: readonly PdfChangeType[]) => boolean;
}): PdfCalculationOrder | null {
  const [opened, setOpen] = useState(false);
  const open = building && opened;
  const [read, setRead] = useState<{ doc: Y.Doc | null; set: readonly string[] | null }>({
    doc: null,
    set: null,
  });
  const [listed, setListed] = useState<readonly CalculatedField[] | null>(null);

  // The order set, as it changes, whoever set it.
  useEffect(() => {
    if (!doc) return;
    const reread = () => setRead({ doc, set: PdfLiveChanges.calculationOrder(doc) });
    reread();
    const root = doc.getMap('document');
    const onChange = (event: Y.YMapEvent<unknown>) => {
      if (event.keysChanged.has(CALCULATION_ORDER_ENTRY)) reread();
    };
    root.observe(onChange);
    return () => root.unobserve(onChange);
  }, [doc]);
  const set = read.doc === doc ? read.set : null;

  // The fields calculated, asked of the engine while the order shows and again whenever the fields are read anew.
  useEffect(() => {
    if (!open || !engine) return;
    let cancelled = false;
    void engine.calculationOrder().then(
      (calculated) => {
        if (!cancelled) setListed(calculated);
      },
      () => {
        debugLog('[pdf] calculation-order-failed');
        if (!cancelled) setListed([]);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [open, engine, fields]);

  const names = useMemo(() => {
    if (!listed) return null;
    return FieldCalculationOrder.calculated(listed, [
      ...(set ?? []),
      ...listed.map(({ name }) => name),
    ]);
  }, [listed, set]);

  const rows = useMemo((): readonly PdfCalculationRow[] | null => {
    if (!names || !listed) return null;
    const calculations = new Map(listed.map(({ name, calculation }) => [name, calculation]));
    const later = FieldCalculationOrder.readsLater(names, (name) => calculations.get(name));
    return names.map((name) => ({ name, later: later.get(name) ?? null }));
  }, [names, listed]);

  const can = useCallback(
    (name: string, way: CalculationMove) =>
      names !== null && FieldCalculationOrder.moved(names, name, way) !== null,
    [names],
  );

  const move = useCallback(
    (name: string, way: CalculationMove) => {
      const next = names ? FieldCalculationOrder.moved(names, name, way) : null;
      const change = next ? PdfChange.setCalculationOrder(set, next) : null;
      if (!next || !change) return;
      // The step is made on the field's first page, else the first page.
      const at = Math.max(
        0,
        (fields ?? []).findIndex((page) => page.some((field) => field.name === name)),
      );
      const page = pages[at]?.name;
      if (!page || !write(page, at, [change])) return;
      track('Pdf', 'Reordered', 'CalculationOrder');
      debugLog(`[pdf] calculation-order-set count=${next.length}`);
    },
    [names, set, fields, pages, write],
  );

  return useMemo(
    () => (building ? { open, setOpen, rows: open ? rows : null, can, move } : null),
    [building, open, rows, can, move],
  );
}
