// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Tab } from '@livedoc/document';
import { useSlideDeck } from './useSlideDeck';

// docs/specs/012-collaboration/presentation-mode.md "Who receives the notes": an Editor previewing a lower role runs
// the deck that role receives, and keeps their own whole.
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const tabs = [{ id: 't', name: 'Tab', elements: [] }] as unknown as Tab[];
const slide = { id: 's1', tabId: 't', elementIds: ['a'], name: 'Results' };
const hidden = { id: 's2', tabId: 't', elementIds: ['b'], hidden: true };
const STORED = JSON.stringify({
  decks: [{ slides: [{ ...slide, notes: 'Say it slowly', minutes: 4 }, hidden] }],
});

function deck(asAudience: boolean) {
  const { result } = renderHook(() =>
    useSlideDeck({
      prefs: {},
      commitPrefs: () => {},
      tabs,
      activeTabId: 't',
      setActiveId: () => {},
      readSelection: () => ({ ids: new Set() }) as never,
      setSelectedId: () => {},
      setMultiSelectedIds: () => {},
      isReadOnly: asAudience,
      asAudience,
    }),
  );
  act(() => result.current.hydrateDeck(STORED));
  return result.current;
}

describe('the run of a deck', () => {
  it('carries the notes and the budget for an Editor', () => {
    expect(deck(false).runnable[0]!.slide).toMatchObject({ notes: 'Say it slowly', minutes: 4 });
  });

  it('carries neither while previewing a lower role, and the deck itself stays whole', () => {
    const { runnable, deck: held } = deck(true);
    expect(runnable.map((r) => r.slide)).toEqual([slide]);
    expect(held.slides).toHaveLength(2);
    expect(held.slides[0]!.notes).toBe('Say it slowly');
  });
});
