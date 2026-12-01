'use client';

import { useMemo } from 'react';
import { EMPTY_ITEM_STORE, typesOf, type ItemTypeCatalogue } from '@livedoc/items';
import type { PlanItems } from '@/hooks/plan/usePlanItems';
import type { ItemTypesSlice } from '@/hooks/plan/useItemTypes';
import type { PlanCardPresence } from '@/components/plan/PlanContext';
import type { PlanPresence } from '@/hooks/plan/usePlanPresence';
import { usePlanStateField, whenPlanPart, type PlanState } from './plan-part-store';
import { deliverItemTypes } from './plan-room';

const NO_ITEMS: PlanItems['items'] = new Map();
const NO_PRESENCE: ReadonlyMap<string, PlanCardPresence> = new Map();

/**
 * The document's items, item types and card presence as the core reads them (docs/specs/006-document/
 * kinds-outside-the-canvas.md "The Plan part"): the part's own once it is in; until then stand-ins whose reads are
 * empty (the items still loading, the types as stored) and whose writes wait for the part and then run there, so no
 * write made meanwhile is lost.
 */
export function usePlanPartView(opts: {
  documentId: string | null;
  ownerId: string;
  storedItemTypes: ItemTypeCatalogue | null;
}): { planItems: PlanItems; itemTypes: ItemTypesSlice; planPresence: PlanPresence } {
  const planItems = usePlanStateField('planItems');
  const itemTypes = usePlanStateField('itemTypes');
  const planPresence = usePlanStateField('planPresence');
  const { documentId, ownerId, storedItemTypes } = opts;
  const standIn = useMemo(() => {
    // A write waits for the part and runs there; false when there is no document to write to.
    const write = (act: string, run: (state: PlanState) => Promise<boolean>): Promise<boolean> =>
      documentId ? whenPlanPart(documentId, act).then(run) : Promise.resolve(false);
    // A card type change waits for the part and is made there.
    const change = (run: (types: ItemTypesSlice) => void): void => {
      if (documentId)
        void whenPlanPart(documentId, 'item-types').then((state) => run(state.itemTypes));
    };
    const planItems: PlanItems = {
      store: EMPTY_ITEM_STORE,
      items: NO_ITEMS,
      status: 'loading',
      self: null,
      write: (made) => write('item-write', (s) => s.planItems.write(made)),
      writeQuiet: (made, quiet) => write('item-write', (s) => s.planItems.writeQuiet(made, quiet)),
      comment: (itemId, action) =>
        write('item-comment', (s) => s.planItems.comment(itemId, action)),
      // The part fetches the items as it mounts, so a room op or a resync meanwhile has nothing to do.
      receive: () => undefined,
      refetch: () => undefined,
      ownerId,
    };
    const catalogue = storedItemTypes;
    const itemTypes: ItemTypesSlice = {
      catalogue,
      types: typesOf(catalogue),
      saveType: (type) => change((t) => t.saveType(type)),
      deleteType: (typeId) => change((t) => t.deleteType(typeId)),
      addTypes: (defs) => change((t) => t.addTypes(defs)),
      addDefaultTypes: () => change((t) => t.addDefaultTypes()),
      saveCatalogue: (next) => change((t) => t.saveCatalogue(next)),
      receive: (op) => {
        if (documentId) deliverItemTypes(documentId, op);
      },
    };
    const planPresence: PlanPresence = {
      presence: NO_PRESENCE,
      receive: () => undefined,
      // Nothing is held while the part is out: a card is only held on a board the part draws.
      publish: () => undefined,
      reannounce: () => undefined,
    };
    return { planItems, itemTypes, planPresence };
  }, [documentId, ownerId, storedItemTypes]);
  return useMemo(
    () => ({
      planItems: planItems ?? standIn.planItems,
      itemTypes: itemTypes ?? standIn.itemTypes,
      planPresence: planPresence ?? standIn.planPresence,
    }),
    [planItems, itemTypes, planPresence, standIn],
  );
}
