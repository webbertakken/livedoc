import { describe, expect, it } from 'vitest';
import type { Item } from '@livedoc/items';
import { openCardGoneMessage } from './open-card-gone';

// docs/specs/026-plan/plan-board.md "Open an item": the open card trashed or deleted by someone else.

const ADA = { id: 'ada', name: 'Ada', color: '#f00' };
const card = (over: Partial<Item> = {}): Item => ({
  id: 'c',
  type: 'task',
  key: 12,
  rank: 'i',
  fields: { title: 'Ship it', status: 'trash' },
  rev: 2,
  createdAt: 0,
  updatedAt: 0,
  createdBy: ADA,
  updatedBy: ADA,
  ...over,
});

describe('openCardGoneMessage', () => {
  it('names who moved the card to the Trash', () => {
    expect(openCardGoneMessage({ key: 12, by: ADA, trashed: true }, 'me', false)).toBe(
      'Ada moved #12 to the Trash.',
    );
  });

  it('names no one for a card deleted for good, or trashed by this person elsewhere', () => {
    expect(openCardGoneMessage({ key: 12, by: null, trashed: false }, 'me', false)).toBe(
      '#12 was deleted.',
    );
    expect(
      openCardGoneMessage({ key: 12, by: { ...ADA, id: 'me' }, trashed: true }, 'me', false),
    ).toBe('#12 was moved to the Trash.');
  });

  it('says the unsaved text is kept', () => {
    expect(openCardGoneMessage({ key: 12, by: ADA, trashed: true }, 'me', true)).toBe(
      'Ada moved #12 to the Trash. Your unsaved text is kept.',
    );
  });

  it('cuts a long name so the message fits a toast', () => {
    const long = { ...ADA, name: 'A'.repeat(60) };
    const message = openCardGoneMessage({ key: 12, by: long, trashed: true }, 'me', true);
    expect(message.length).toBeLessThanOrEqual(90);
    expect(message).toContain('…');
  });

  it('reads the card as it was last seen', async () => {
    const { goneCardOf } = await import('./open-card-gone');
    expect(goneCardOf(card())).toEqual({ key: 12, by: ADA, trashed: true });
    expect(goneCardOf(card(), true)).toEqual({ key: 12, by: null, trashed: false });
  });
});
