// @vitest-environment jsdom

// The bottom bar's right-hand cluster (docs/specs/007-editor/editor-tour.md "Where it appears"): the Start Tour button
// leads it, immediately left of Search, then Settings; with no tour on offer, Search leads.

import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { publishTourOffer, resetTourOffersForTests } from '@/components/tour/tour-offer';
import { resetTourOfferButtonForTests } from '@/components/tour/TourOfferButton';
import { ChromeControls } from './ChromeControls';

afterEach(() => {
  cleanup();
  act(() => resetTourOffersForTests());
  resetTourOfferButtonForTests();
});

const controls = () =>
  [...screen.getByTestId('bar').querySelectorAll('button, a')].map((el) =>
    el.getAttribute('aria-label'),
  );

function Bar() {
  return (
    <div data-testid="bar">
      <ChromeControls
        onOpenSearch={() => {}}
        onOpenSettings={() => {}}
        labelled
        appearance={false}
      />
    </div>
  );
}

describe('ChromeControls order', () => {
  it('puts the Start Tour button first, immediately left of Search, then Settings', () => {
    render(<Bar />);
    act(() => publishTourOffer('draw', { id: 'draw', name: 'Draw', rank: 1, start: () => {} }));
    const order = controls();
    expect(order[0]).toBe('Start Draw Tour');
    expect(order[1]).toBe('Search');
    expect(order.indexOf('Settings')).toBeGreaterThan(1);
  });

  it('leads with Search while no tour is on offer', () => {
    render(<Bar />);
    expect(controls()[0]).toBe('Search');
    expect(controls()).not.toContain('Start Draw Tour');
  });

  // docs/specs/004-interface-design/report-a-bug-entries.md: after Search, unless the host draws it beside the account.
  it('holds Report a Bug after Search unless the host draws it beside the account', () => {
    render(<Bar />);
    expect(controls().slice(0, 2)).toEqual(['Search', 'Report a Bug']);
    cleanup();
    render(
      <div data-testid="bar">
        <ChromeControls onOpenSearch={() => {}} reportBug={false} appearance={false} />
      </div>,
    );
    expect(controls()).not.toContain('Report a Bug');
  });

  it('keeps offering a tour after it is taken, so it can be taken again', () => {
    let starts = 0;
    render(<Bar />);
    act(() =>
      publishTourOffer('draw', { id: 'draw', name: 'Draw', rank: 1, start: () => (starts += 1) }),
    );
    act(() => screen.getByRole('button', { name: 'Start Draw Tour' }).click());
    act(() => screen.getByRole('button', { name: 'Start Draw Tour' }).click());
    expect(starts).toBe(2);
  });
});
