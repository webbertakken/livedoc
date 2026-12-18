'use client';

// Format > Arrange on what the Object tool selects (docs/specs/035-pdf-documents/objects.md "Arranging"): Bring to
// front, Bring forward, Send backward and Send to back give each object the rank its step puts it at among the page's
// pictures and shapes, several moved as one, each dimmed where they already stand there, each one step of undo. The
// page's own objects and how many objects its content holds are the page's as read (usePdfObjectPage.ts); the
// pictures and shapes added, the deleted and every order are the edits'. Only in Editing, with the tool in hand.
import { useMemo, useSyncExternalStore } from 'react';
import {
  ObjectName,
  ObjectOrder,
  type ObjectOrderStep,
  type OrderedObject,
} from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { PdfObjectSelection } from './pdf-object-selection';
import { objectKey, type PdfObjectEdits, type PdfObjectName } from './usePdfObjectEdits';
import type { PdfObjectPage } from './usePdfObjectPage';

/** Format > Arrange's items, by the step each takes. */
export const ARRANGE_ITEMS: Readonly<Record<string, ObjectOrderStep>> = {
  'arrange-bring-to-front': 'front',
  'arrange-bring-forward': 'forward',
  'arrange-send-backward': 'backward',
  'arrange-send-to-back': 'back',
};

/** The page's pictures and shapes as the order reckons them: its own still drawn, then those added. */
export function orderedObjects(
  edits: Pick<PdfObjectEdits, 'removed' | 'added' | 'orders'>,
  { page, names, count }: Pick<PdfObjectPage, 'page' | 'names' | 'count'>,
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

/** Format > Arrange's actions on what is selected on `read`'s page; none before it is read. */
export function usePdfObjectOrder(
  edits: Pick<PdfObjectEdits, 'selection' | 'removed' | 'added' | 'orders' | 'orderEach'>,
  read: PdfObjectPage | null,
): OfficeActions {
  const { selection, orderEach, removed, added, orders } = edits;
  const chosen = useSyncExternalStore(selection.subscribe, selection.get, () => null);

  return useMemo((): OfficeActions => {
    if (!chosen || !read || read.page !== chosen.page) return {};
    const page = read.page;
    const objects = orderedObjects({ removed, added, orders }, read);
    const picked = PdfObjectSelection.all(chosen);
    return Object.fromEntries(
      Object.entries(ARRANGE_ITEMS).map(([item, step]) => {
        const next = ObjectOrder.steps(
          objects,
          picked.map(({ name }) => name),
          step,
          read.count,
        );
        const ordered = picked.flatMap((object) => {
          const order = next?.get(object.name);
          return order === undefined ? [] : [{ object, order }];
        });
        return [
          item,
          {
            run: () => {
              if (ordered.length > 0) orderEach(page, ordered);
            },
            disabled: ordered.length === 0,
          },
        ];
      }),
    );
  }, [chosen, read, removed, added, orders, orderEach]);
}
