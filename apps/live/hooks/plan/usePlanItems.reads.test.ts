// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item, ItemStoreState } from '@livedoc/items';

// docs/specs/026-plan/items.md "Live for everyone": a fetch never undoes what the client changed or heard while it
// was in flight.

const api = vi.hoisted(() => ({
  fetchItems: vi.fn(),
  writeItem: vi.fn(),
  writeItemComment: vi.fn(),
}));
vi.mock('@/lib/api/items', () => api);
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

import { usePlanItems } from './usePlanItems';

const PERSON = { id: 'p', name: 'Me', color: '#2563eb' };
const card = (id: string, key: number, rev = 1): Item => ({
  id,
  type: 'task',
  key,
  rank: `i${key}`,
  fields: { title: id, status: 'todo' },
  rev,
  createdAt: 0,
  updatedAt: 0,
  createdBy: PERSON,
  updatedBy: PERSON,
});

// A read the test answers when it chooses, as a slow network does.
function slowRead() {
  let answer: (store: ItemStoreState) => void = () => {};
  const read = new Promise<ItemStoreState>((resolve) => (answer = resolve));
  api.fetchItems.mockReturnValueOnce(read);
  return answer;
}

function render() {
  return renderHook(() =>
    usePlanItems({
      documentId: 'doc',
      ready: true,
      ownerId: 'owner-me',
      name: 'Me',
      color: '#2563eb',
      shareCode: null,
      tabScope: null,
      pushUndo: vi.fn(),
      onError: vi.fn(),
      onMentioned: vi.fn(),
    }),
  );
}

const ids = (items: ReadonlyMap<string, Item>) => [...items.keys()].sort();

beforeEach(() => {
  vi.clearAllMocks();
  api.fetchItems.mockResolvedValue({ items: [card('one', 1)], rev: 1, nextKey: 2 });
});

describe('usePlanItems, a read in flight', () => {
  it('keeps a card made while the read was in flight, once its write has landed', async () => {
    const answerRead = slowRead();
    api.writeItem.mockResolvedValue({ upserts: [card('made', 2, 2)], removed: [], rev: 2 });
    const { result } = render();
    await waitFor(() => expect(result.current.self).toBeTruthy());
    expect(api.fetchItems).toHaveBeenCalledTimes(1);
    await act(async () => {
      await result.current.write({
        kind: 'create',
        creates: [
          { id: 'made', type: 'task', fields: { title: 'made' }, place: { status: 'todo' } },
        ],
      });
    });
    // The read was answered before the write landed: it knows nothing of the new card.
    await act(async () => answerRead({ items: [card('one', 1)], rev: 1, nextKey: 2 }));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(ids(result.current.items)).toEqual(['made', 'one']);
  });

  it('keeps a card removed while the read was in flight gone', async () => {
    const { result } = render();
    await waitFor(() => expect(result.current.items.size).toBe(1));
    const answerRead = slowRead();
    act(() => result.current.refetch());
    await waitFor(() => expect(api.fetchItems).toHaveBeenCalledTimes(2), { timeout: 2_000 });
    api.writeItem.mockResolvedValue({ upserts: [], removed: ['one'], rev: 2 });
    await act(async () => {
      await result.current.write({ kind: 'delete', id: 'one' });
    });
    await act(async () => answerRead({ items: [card('one', 1)], rev: 1, nextKey: 2 }));
    expect(ids(result.current.items)).toEqual([]);
  });

  it('keeps a card someone else made while the read was in flight', async () => {
    const answerRead = slowRead();
    const { result } = render();
    act(() =>
      result.current.receive({ kind: 'items', rev: 1, upserts: [card('theirs', 2)], removed: [] }),
    );
    await act(async () => answerRead({ items: [card('one', 1)], rev: 0, nextKey: 2 }));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(ids(result.current.items)).toEqual(['one', 'theirs']);
  });

  it('takes the next read as it is: a card gone from it was removed elsewhere', async () => {
    const { result } = render();
    await waitFor(() => expect(result.current.items.size).toBe(1));
    api.fetchItems.mockResolvedValue({ items: [], rev: 3, nextKey: 2 });
    act(() => result.current.refetch());
    await waitFor(() => expect(result.current.items.size).toBe(0), { timeout: 2_000 });
  });
});
