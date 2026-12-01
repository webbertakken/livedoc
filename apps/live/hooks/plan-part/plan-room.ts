'use client';

// The room's Plan ops while the Plan part may be out (docs/specs/006-document/kinds-outside-the-canvas.md "The Plan
// part"): the core's room hands each one here, and it reaches the part when the part is in. While it is out, an item
// write is dropped (the part fetches the items as it mounts), while the newest card types and each peer's hold on a
// card are kept for the part to take as it mounts, since nothing would fetch those again.
import type { ItemsRoomOp, ItemTypesRoomOp } from '@livedoc/api-schema';
import { debugLog } from '@/lib/debug-log';
import { planStateFor } from './plan-part-store';

export type PlanPresenceOp = { tabId: string; itemId: string | null; state?: 'drag' | 'view' };

export type HeldPlanOps = {
  itemTypes: ItemTypesRoomOp | null;
  presence: ReadonlyMap<string, PlanPresenceOp>;
};

let held: { documentId: string } & HeldPlanOps = {
  documentId: '',
  itemTypes: null,
  presence: new Map(),
};

function heldFor(documentId: string): typeof held {
  if (held.documentId !== documentId) held = { documentId, itemTypes: null, presence: new Map() };
  return held;
}

/** The api's item writes: to the part, or dropped while it is out (its fetch on mount brings them). */
export function deliverItems(documentId: string, op: ItemsRoomOp): void {
  const state = planStateFor(documentId);
  if (state) state.planItems.receive(op);
  else debugLog('[plan-part] items op dropped', { rev: op.rev });
}

/** A stored card type catalogue: to the part, or kept (the newest only) for it to take as it mounts. */
export function deliverItemTypes(documentId: string, op: ItemTypesRoomOp): void {
  const state = planStateFor(documentId);
  if (state) return state.itemTypes.receive(op);
  const kept = heldFor(documentId);
  const keptRev = kept.itemTypes?.itemTypesRev;
  // An op from before revisions is taken as the newest, as the part takes it.
  if (keptRev !== undefined && op.itemTypesRev !== undefined && op.itemTypesRev < keptRev) return;
  kept.itemTypes = op;
  debugLog('[plan-part] item types held', { rev: op.itemTypesRev ?? null });
}

/** A peer's hold on a card: to the part, or kept (each peer's last) for it to take as it mounts. */
export function deliverPlanPresence(documentId: string, from: string, op: PlanPresenceOp): void {
  const state = planStateFor(documentId);
  if (state) return state.planPresence.receive(from, op);
  const kept = heldFor(documentId);
  kept.presence = new Map(kept.presence).set(from, op);
}

/** The room rejoined or resynced: the part's items are fetched again and its hold said again; nothing while out. */
export function planRoomRejoined(documentId: string, resync: 'joined' | 'resync'): void {
  const state = planStateFor(documentId);
  if (!state) return;
  state.planItems.refetch();
  if (resync === 'joined') state.planPresence.reannounce();
}

/** What was kept for this document while the part was out, handed over once. */
export function takeHeldPlanOps(documentId: string): HeldPlanOps {
  const kept = heldFor(documentId);
  held = { documentId, itemTypes: null, presence: new Map() };
  return { itemTypes: kept.itemTypes, presence: kept.presence };
}
