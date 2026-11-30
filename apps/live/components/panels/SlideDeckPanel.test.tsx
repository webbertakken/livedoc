// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Deck } from '@livedoc/document';
import type { SlideDeckState } from '@/app/document/[id]/useSlideDeck';
import { SlideDeckPanel } from './SlideDeckPanel';

// docs/specs/012-collaboration/presentation-mode.md "The Slide Deck panel".
vi.mock('@/components/plan/PlanContext', () => ({ usePlan: () => undefined }));
vi.mock('@/hooks/canvas/useSelectionStore', () => ({ useSelectionOf: () => new Set() }));
vi.mock('@/lib/telemetry', () => ({ track: () => {} }));

afterEach(cleanup);
// jsdom has no ResizeObserver; the panel's measuring is not under test here.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const noop = () => {};
function state(deck: Deck): SlideDeckState {
  return {
    deck,
    openSlideId: null,
    openSlideInEditor: noop,
    runnable: [],
    tabs: [],
    headlines: new Map(),
    newSlideFromSelection: noop,
    addSelectionToSlide: noop,
    removeFromSlide: noop,
    renameSlide: noop,
    setSlideNotes: noop,
    setSlideMinutes: noop,
    deleteSlide: noop,
    toggleSlideHidden: noop,
    duplicateSlide: noop,
    reorderSlides: noop,
    start: async () => {},
    startingDeck: false,
    config: {},
    updateConfig: noop,
  } as unknown as SlideDeckState;
}

const tabs = [
  { id: 'a', name: 'Here' },
  { id: 'b', name: 'There' },
];

function panel(deck: Deck, extra: Partial<SlideDeckState> = {}) {
  return render(
    <SlideDeckPanel
      state={{ ...state(deck), ...extra }}
      tabs={tabs}
      activeTabId="a"
      isReadOnly={false}
      position={null}
      onMoveTo={noop}
    />,
  );
}

describe('SlideDeckPanel', () => {
  it('asks for a selection in the empty hint', () => {
    panel({ slides: [] });
    expect(screen.getByText(/first slide, then press/).textContent).toContain(
      'then press New slide.',
    );
  });

  it('names a slide by its headline and its tab, and counts the deck and its minutes', () => {
    panel(
      {
        slides: [
          { id: 's1', tabId: 'a', elementIds: ['x'], minutes: 3 },
          { id: 's2', tabId: 'b', elementIds: ['y', 'z'], minutes: 2, notes: 'Hi' },
        ],
      },
      { headlines: new Map([['s1', 'The next ten years']]) },
    );
    expect(screen.getByText('The next ten years')).toBeTruthy();
    expect(screen.getByText('Here · 1 element')).toBeTruthy();
    expect(screen.getByText('There · 2 elements')).toBeTruthy();
    expect(screen.getByText('2 slides · 5 min')).toBeTruthy();
    expect(screen.getByLabelText('Has speaker notes')).toBeTruthy();
  });

  it('offers selection edits on a slide of elements', () => {
    panel({ slides: [{ id: 's1', tabId: 'a', elementIds: ['x'] }] });
    fireEvent.click(screen.getByRole('button', { name: /Options for/ }));
    expect(screen.getByText('Selection')).toBeTruthy();
  });

  // A slide stored from a page (docs/specs/034-text-documents/migration.md "Pages mode removed") is a slide like any
  // other: Delete is offered, and the confirmation says what it says for any slide.
  it('offers Delete on a slide stored from a page', () => {
    panel({ slides: [{ id: 's1', tabId: 'a', elementIds: [], pageId: 'p1' }] });
    fireEvent.click(screen.getByRole('button', { name: /Options for/ }));
    fireEvent.click(screen.getByLabelText('Delete'));
    expect(screen.getByText(/The elements stay on the canvas\./)).toBeTruthy();
  });
});

// docs/specs/016-platform/web-performance.md "Work only when it can change what shows": the rows' pictures are
// drawn by the open panel, from the tabs the deck holds.
describe('SlideDeckPanel row pictures', () => {
  it('draws each slide from its tab', () => {
    const deck: Deck = { slides: [{ id: 's1', tabId: 'a', elementIds: ['box'] }] };
    const withTabs = {
      ...state(deck),
      tabs: [
        {
          id: 'a',
          name: 'Here',
          elements: [
            {
              id: 'box',
              type: 'shape',
              shape: 'square',
              x: 0,
              y: 0,
              width: 120,
              height: 60,
              label: 'Box',
            },
          ],
        },
      ],
    } as unknown as SlideDeckState;
    const { container } = render(
      <SlideDeckPanel
        state={withTabs}
        tabs={tabs}
        activeTabId="a"
        isReadOnly={false}
        position={null}
        onMoveTo={noop}
      />,
    );
    expect(
      container.querySelector('svg[viewBox][aria-hidden] rect, svg[viewBox][aria-hidden] path'),
    ).toBeTruthy();
  });
});
