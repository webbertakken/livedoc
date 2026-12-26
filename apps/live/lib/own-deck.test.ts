import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SharedDocumentResolution } from './api/core';

// docs/specs/012-collaboration/presentation-mode.md "Who receives the notes": an owner on their own Viewer link edits,
// so the deck they hold is the whole one.
const apiLoadDocument = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api-client', () => ({ apiLoadDocument }));

import { withOwnDeck } from './own-deck';

const resolved = (over: object = {}) =>
  ({
    document: { id: 'd1', ownerId: 'me', name: 'Talk', presentation: 'for-audience' },
    role: 'view',
    tabId: null,
    ...over,
  }) as unknown as SharedDocumentResolution;

beforeEach(() => {
  apiLoadDocument.mockReset();
  apiLoadDocument.mockResolvedValue({ id: 'd1', presentation: 'whole' });
});

describe('withOwnDeck', () => {
  it.each(['view', 'participate'])(
    'gives the owner on a %s link their whole deck',
    async (role) => {
      const out = await withOwnDeck('me', resolved({ role }));

      expect(apiLoadDocument).toHaveBeenCalledWith('me', 'd1');
      expect(out).toEqual(
        resolved({
          role,
          document: { id: 'd1', ownerId: 'me', name: 'Talk', presentation: 'whole' },
        }),
      );
    },
  );

  it.each([
    ['a visitor', 'someone', resolved()],
    ['an owner on an Editor link', 'me', resolved({ role: 'edit' })],
    ['an owner on a link to one tab, which has no deck', 'me', resolved({ tabId: 't1' })],
    ['a password still asked for', 'me', { passwordRequired: true, invalid: false } as never],
    ['a link that opens nothing', 'me', null],
  ])('asks for nothing more for %s', async (_, selfId, resolution) => {
    expect(await withOwnDeck(selfId, resolution)).toBe(resolution);
    expect(apiLoadDocument).not.toHaveBeenCalled();
  });

  it('fails the open rather than hand an owner a deck that is not whole', async () => {
    apiLoadDocument.mockResolvedValue(null);
    await expect(withOwnDeck('me', resolved())).rejects.toThrow('could not be read');
  });
});
