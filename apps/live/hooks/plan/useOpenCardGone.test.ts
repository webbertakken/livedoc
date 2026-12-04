// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Item } from '@livedoc/items';
import { createUnsentTexts } from '@/components/plan/unsent-text';
import { useOpenCardGone } from './useOpenCardGone';

// docs/specs/026-plan/plan-board.md "Open an item": the open card trashed or deleted by someone else.

const ADA = { id: 'ada', name: 'Ada', color: '#f00' };
const card = (status = 'todo', by = ADA): Item => ({
  id: 'c',
  type: 'task',
  key: 12,
  rank: 'i',
  fields: { title: 'Ship it', status },
  rev: 1,
  createdAt: 0,
  updatedAt: 0,
  createdBy: ADA,
  updatedBy: by,
});
const store = (...items: Item[]) => new Map(items.map((i) => [i.id, i]));

function setup(first: { openItemId: string | null; items: ReadonlyMap<string, Item> }) {
  const unsent = createUnsentTexts();
  const close = vi.fn();
  const notice = vi.fn();
  const hook = renderHook(
    (props: { openItemId: string | null; items: ReadonlyMap<string, Item> }) =>
      useOpenCardGone({ ...props, selfId: 'me', unsent, close, notice }),
    { initialProps: first },
  );
  return { ...hook, unsent, close, notice };
}

describe('useOpenCardGone', () => {
  it('closes the open card someone else trashed and names them', () => {
    const { rerender, close, notice } = setup({ openItemId: 'c', items: store(card()) });
    rerender({ openItemId: 'c', items: store(card('trash')) });
    expect(close).toHaveBeenCalledOnce();
    expect(notice).toHaveBeenCalledWith({
      message: 'Ada moved #12 to the Trash.',
      unsentText: null,
    });
  });

  it('closes a card deleted for good, keeping the unsaved text for Copy', () => {
    const { rerender, close, notice, unsent } = setup({ openItemId: 'c', items: store(card()) });
    unsent.note('title', 'Title', 'Ship it today');
    rerender({ openItemId: 'c', items: store() });
    expect(close).toHaveBeenCalledOnce();
    expect(notice).toHaveBeenCalledWith({
      message: '#12 was deleted. Your unsaved text is kept.',
      unsentText: 'Ship it today',
    });
    expect(unsent.discarded()).toBe(true);
  });

  it('leaves open a card opened while already in the Trash, or before the items loaded', () => {
    const { rerender, close } = setup({ openItemId: 'c', items: store(card('trash')) });
    rerender({ openItemId: 'c', items: store() });
    rerender({ openItemId: null, items: store() });
    rerender({ openItemId: 'c', items: store() });
    expect(close).not.toHaveBeenCalled();
  });

  it('does nothing when the open card stays live, or another card goes', () => {
    const other = { ...card('trash'), id: 'd' };
    const { rerender, close } = setup({ openItemId: 'c', items: store(card()) });
    rerender({ openItemId: 'c', items: store(card(), other) });
    expect(close).not.toHaveBeenCalled();
  });

  it('starts each opened card with nothing unsent', () => {
    const { rerender, unsent } = setup({ openItemId: 'c', items: store(card()) });
    unsent.note('title', 'Title', 'draft');
    rerender({ openItemId: null, items: store(card()) });
    expect(unsent.take()).toEqual([]);
  });
});
