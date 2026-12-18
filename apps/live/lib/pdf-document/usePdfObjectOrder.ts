'use client';

// Format > Arrange on the object the Object tool selects (docs/specs/035-pdf-documents/objects.md "Arranging"): Bring
// to front, Bring forward, Send backward and Send to back give it the rank its step puts it at among the page's
// pictures and shapes, each dimmed where it already stands there, each one step of undo. The page's own objects and
// how many objects its content holds are read once a page selected on; the pictures and shapes added, the deleted and
// every order are the edits'. Only in Editing, with the tool in hand.
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  ObjectName,
  ObjectOrder,
  type ObjectOrderStep,
  type OrderedObject,
  type PageObject,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { objectKey, type PdfObjectEdits, type PdfObjectName } from './usePdfObjectEdits';

/** Format > Arrange's items, by the step each takes. */
export const ARRANGE_ITEMS: Readonly<Record<string, ObjectOrderStep>> = {
  'arrange-bring-to-front': 'front',
  'arrange-bring-forward': 'forward',
  'arrange-send-backward': 'backward',
  'arrange-send-to-back': 'back',
};

/** A page's own objects as read, and how many objects its content holds. */
type PageRead = {
  readonly page: number;
  readonly names: readonly PdfObjectName[];
  readonly count: number;
};

/** The page's pictures and shapes as the order reckons them: its own still drawn, then those added. */
export function orderedObjects(
  edits: Pick<PdfObjectEdits, 'removed' | 'added' | 'orders'>,
  { page, names, count }: PageRead,
): OrderedObject<PdfObjectName>[] {
  const ranked = (name: PdfObjectName, own: number): OrderedObject<PdfObjectName> => {
    const order = edits.orders.get(objectKey(page, name));
    return { name, own, ...(order === undefined ? {} : { order }) };
  };
  const own = names
    .filter((name) => !edits.removed.has(objectKey(page, name)))
    .map((name) => ranked(name, ObjectName.index(name as ObjectName)));
  const added = (edits.added.get(page) ?? []).map(({ name }, at) =>
    ranked(name, ObjectOrder.addedRank(count, at)),
  );
  return [...own, ...added];
}

export function usePdfObjectOrder(
  edits: Pick<PdfObjectEdits, 'tool' | 'selection' | 'removed' | 'added' | 'orders' | 'order'>,
  engine: Pick<PdfEngine, 'pageObjects'> | null,
  editing: boolean,
): OfficeActions {
  const { tool, selection, order, removed, added, orders } = edits;
  const inHand = useSyncExternalStore(tool.subscribe, tool.inHand, () => false);
  const chosen = useSyncExternalStore(selection.subscribe, selection.get, () => null);
  const [read, setRead] = useState<(PageRead & { engine: object }) | null>(null);
  const page = editing && inHand ? chosen?.page : undefined;

  useEffect(() => {
    if (page === undefined || !engine || (read?.page === page && read.engine === engine))
      return undefined;
    let gone = false;
    engine
      .pageObjects(page)
      .then((answer) => {
        if (gone || !answer) return;
        const names = answer.objects.map(({ name }) => name);
        setRead({ page, names, count: answer.count, engine });
      })
      .catch((error: unknown) => debugLog(`[pdf] objects-failed page=${page + 1}`, error));
    return () => {
      gone = true;
    };
  }, [page, engine, read]);

  return useMemo((): OfficeActions => {
    if (!chosen || page === undefined || !read || read.page !== page || read.engine !== engine)
      return {};
    const objects = orderedObjects({ removed, added, orders }, read);
    const object: PageObject = chosen.object;
    return Object.fromEntries(
      Object.entries(ARRANGE_ITEMS).map(([item, step]) => {
        const next = ObjectOrder.step(objects, object.name, step, read.count);
        return [
          item,
          {
            run: () => {
              if (next !== null) order(page, object, next);
            },
            disabled: next === null,
          },
        ];
      }),
    );
  }, [chosen, page, read, engine, removed, added, orders, order]);
}
