// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ItemsRoomOp, ItemTypesRoomOp } from '@livedoc/api-schema';
import type { PlanState } from './plan-part-store';

vi.mock('@/components/plan/part/PlanPartHost', () => ({ PlanPartHost: () => null }));

type Store = typeof import('./plan-part-store');
type Room = typeof import('./plan-room');
let store: Store;
let room: Room;

beforeEach(async () => {
  vi.resetModules();
  store = await import('./plan-part-store');
  room = await import('./plan-room');
});

function aPart() {
  const state = {
    planItems: { receive: vi.fn(), refetch: vi.fn() },
    itemTypes: { receive: vi.fn() },
    planPresence: { receive: vi.fn(), reannounce: vi.fn() },
  };
  return { state, published: state as unknown as PlanState };
}

const itemsOp = { kind: 'items', rev: 4, upserts: [], removed: [] } as unknown as ItemsRoomOp;
const typesOp = (rev?: number) =>
  ({ kind: 'item-types', itemTypes: null, itemTypesRev: rev }) as unknown as ItemTypesRoomOp;

describe('the room’s Plan ops', () => {
  it('reach the part when it is in for the document', async () => {
    const { state, published } = aPart();
    await store.requestPlanPart('doc-1', 'plan-tab');
    store.publishPlanState(published);

    room.deliverItems('doc-1', itemsOp);
    room.deliverItemTypes('doc-1', typesOp(2));
    room.deliverPlanPresence('doc-1', 'peer', { tabId: 't', itemId: 'i' });

    expect(state.planItems.receive).toHaveBeenCalledWith(itemsOp);
    expect(state.itemTypes.receive).toHaveBeenCalledWith(typesOp(2));
    expect(state.planPresence.receive).toHaveBeenCalledWith('peer', { tabId: 't', itemId: 'i' });
  });

  it('never reach a part in for another document', async () => {
    const { state, published } = aPart();
    await store.requestPlanPart('doc-1', 'plan-tab');
    store.publishPlanState(published);

    room.deliverItems('doc-2', itemsOp);

    expect(state.planItems.receive).not.toHaveBeenCalled();
  });

  it('drop an item write while the part is out: its fetch on mount brings it', () => {
    room.deliverItems('doc-1', itemsOp);

    expect(room.takeHeldPlanOps('doc-1')).toEqual({ itemTypes: null, presence: new Map() });
  });

  it('keep the newest card types and each peer’s last hold while the part is out, handed over once', () => {
    room.deliverItemTypes('doc-1', typesOp(3));
    room.deliverItemTypes('doc-1', typesOp(2));
    room.deliverPlanPresence('doc-1', 'a', { tabId: 't', itemId: 'x' });
    room.deliverPlanPresence('doc-1', 'a', { tabId: 't', itemId: 'y', state: 'drag' });
    room.deliverPlanPresence('doc-1', 'b', { tabId: 't', itemId: null });

    const held = room.takeHeldPlanOps('doc-1');

    expect(held.itemTypes).toEqual(typesOp(3));
    expect([...held.presence]).toEqual([
      ['a', { tabId: 't', itemId: 'y', state: 'drag' }],
      ['b', { tabId: 't', itemId: null }],
    ]);
    expect(room.takeHeldPlanOps('doc-1')).toEqual({ itemTypes: null, presence: new Map() });
  });

  it('take card types from before revisions as the newest', () => {
    room.deliverItemTypes('doc-1', typesOp(5));
    room.deliverItemTypes('doc-1', typesOp(undefined));

    expect(room.takeHeldPlanOps('doc-1').itemTypes).toEqual(typesOp(undefined));
  });

  it('keep nothing of one document for another', () => {
    room.deliverItemTypes('doc-1', typesOp(1));

    expect(room.takeHeldPlanOps('doc-2').itemTypes).toBeNull();
  });

  it('fetch the items again on a rejoin or resync, and say the hold again only on a rejoin', async () => {
    const { state, published } = aPart();
    room.planRoomRejoined('doc-1', 'joined');
    await store.requestPlanPart('doc-1', 'plan-tab');
    store.publishPlanState(published);

    room.planRoomRejoined('doc-1', 'resync');
    expect(state.planItems.refetch).toHaveBeenCalledTimes(1);
    expect(state.planPresence.reannounce).not.toHaveBeenCalled();

    room.planRoomRejoined('doc-1', 'joined');
    expect(state.planItems.refetch).toHaveBeenCalledTimes(2);
    expect(state.planPresence.reannounce).toHaveBeenCalledTimes(1);
  });
});
