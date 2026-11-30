// @vitest-environment jsdom

import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Recent Activity (docs/specs/013-workspace/explorer-home.md): one person's actions are links that
// open the document; several people collapse into a summary that expands; See Timeline leads
// to the feed; no filter controls.

const { track } = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track }));

import { RecentActivity } from './RecentActivity';
import { fixtureAction, fixtureGroup, fixturePerson } from './home-test-utils';

// A fixed afternoon, so every action is earlier today and Today is that day.
const NOW = new Date(2026, 7, 30, 15, 0).getTime();
const today = (h: number, m = 0) => new Date(2026, 7, 30, h, m).getTime();
const todayKey = () => '2026-08-30';

const solo = fixtureGroup({
  id: 'd2:day',
  day: todayKey(),
  documentId: 'd2',
  name: 'Onboarding',
  via: 'own',
  teamName: null,
  folderName: 'Guides',
  people: [fixturePerson('sam', 'Sam')],
  actions: [
    fixtureAction('a2', 'commented', 'sam', today(11), 'Looks good'),
    fixtureAction('a1', 'edited', 'sam', today(9)),
  ],
});
const busy = fixtureGroup({
  id: 'd1:day',
  day: todayKey(),
  people: ['Priya', 'Sam', 'Lee'].map((n) => fixturePerson(n.toLowerCase(), n)),
  actions: [
    fixtureAction('b3', 'assigned_you', 'priya', today(14, 5), 'Review API'),
    fixtureAction('b2', 'edited', 'sam', today(12)),
    fixtureAction('b1', 'commented', 'lee', today(10)),
  ],
});

function renderIt(groups = [busy, solo], onSeeTimeline = vi.fn(), lastSeenAt?: number) {
  render(
    <RecentActivity
      groups={groups}
      lastSeenAt={lastSeenAt}
      loading={false}
      timelineHref="/explorer/timeline"
      onSeeTimeline={onSeeTimeline}
    />,
  );
  return onSeeTimeline;
}

beforeEach(() => {
  track.mockReset();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe('RecentActivity', () => {
  it('shows one person’s actions as links naming who, what, which document and where', () => {
    renderIt();
    const comment = screen.getByRole('link', { name: /Sam commented on Onboarding/ });
    expect(comment.getAttribute('href')).toBe('/document/d2');
    expect(within(comment).getByText('“Looks good”')).toBeTruthy();
    expect(comment.textContent).toContain('My Documents › Guides · ');
    expect(screen.getByRole('link', { name: /Sam edited Onboarding/ })).toBeTruthy();
    fireEvent.click(comment);
    expect(track).toHaveBeenCalledWith('Home', 'Selected', 'WhatHappened');
  });

  // explorer-home.md "Automation speaks for its person", "Unread".
  it("shows an agent's action as its person with the Automation label, and the reader's own as You, never new", () => {
    const mine = fixtureGroup({
      id: 'd3:day',
      day: todayKey(),
      documentId: 'd3',
      name: 'Roadmap',
      people: [fixturePerson('me', 'Me', true)],
      actions: [
        fixtureAction('m2', 'edited', 'me', today(13), null, true),
        fixtureAction('m1', 'edited', 'me', today(12)),
      ],
    });
    renderIt([mine], vi.fn(), today(8));
    const agent = screen.getByRole('link', { name: /You\s*Automation edited Roadmap/ });
    expect(within(agent).getByText('Automation')).toBeTruthy();
    const hand = screen.getByRole('link', { name: /^You edited Roadmap/ });
    expect(hand.querySelector('[data-automation-label]')).toBeNull();
    expect(screen.queryByText('New')).toBeNull();
  });

  it('labels an agent action in an expanded summary, by name', () => {
    const group = fixtureGroup({
      id: 'd4:day',
      day: todayKey(),
      people: [fixturePerson('priya', 'Priya'), fixturePerson('sam', 'Sam')],
      actions: [
        fixtureAction('x2', 'edited', 'priya', today(13), null, true),
        fixtureAction('x1', 'edited', 'sam', today(12)),
      ],
    });
    renderIt([group]);
    fireEvent.click(screen.getByRole('button', { name: /Priya and Sam edited/ }));
    expect(screen.getByRole('link', { name: /^Priya \(Automation\) edited/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Sam edited/ })).toBeTruthy();
  });

  it('collapses several people into one summary that expands to every action', () => {
    renderIt();
    const summary = screen.getByRole('button', {
      name: /Priya, Sam and Lee assigned you an action, edited and commented in Payments architecture/,
    });
    expect(summary.getAttribute('aria-expanded')).toBe('false');
    expect(summary.textContent).toContain('Platform team · 3 updates · ');
    const list = document.getElementById(summary.getAttribute('aria-controls')!)!;
    expect(list.hidden).toBe(true);

    fireEvent.click(summary);
    expect(summary.getAttribute('aria-expanded')).toBe('true');
    expect(list.hidden).toBe(false);
    const rows = within(list).getAllByRole('link');
    expect(rows.map((r) => r.getAttribute('aria-label')?.split(',')[0])).toEqual([
      'Priya assigned you an action',
      'Sam edited',
      'Lee commented',
    ]);
    expect(track).toHaveBeenCalledWith('Home', 'Opened', 'Group');

    fireEvent.click(summary);
    expect(summary.getAttribute('aria-expanded')).toBe('false');
    expect(track).toHaveBeenCalledTimes(1);
  });

  it('marks what is newer than the last look as New, in words', () => {
    renderIt([busy, solo], vi.fn(), today(10, 30));
    expect(screen.getByRole('button', { name: /in Payments architecture\s*New/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Sam commented on Onboarding.*New/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Sam edited Onboarding/ }).textContent).not.toContain(
      'New',
    );
  });

  it('marks nothing for someone who never looked', () => {
    renderIt();
    expect(screen.queryByText('New')).toBeNull();
  });

  it('heads entries by day', () => {
    renderIt();
    expect(screen.getByRole('heading', { name: 'Today' })).toBeTruthy();
  });

  it('opens the Timeline in the app, and leaves modified clicks to the browser', () => {
    const onSeeTimeline = renderIt();
    const link = screen.getByRole('link', { name: 'See Timeline' });
    expect(link.getAttribute('href')).toBe('/explorer/timeline');
    fireEvent.click(link);
    expect(onSeeTimeline).toHaveBeenCalledTimes(1);
    fireEvent.click(link, { metaKey: true });
    expect(onSeeTimeline).toHaveBeenCalledTimes(1);
  });

  it('leaves the section out when nothing happened', () => {
    const { container } = render(
      <RecentActivity
        groups={[]}
        loading={false}
        lastSeenAt={undefined}
        timelineHref="/explorer/timeline"
        onSeeTimeline={() => {}}
      />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('holds its heading and skeleton while it loads, without the link', () => {
    render(
      <RecentActivity
        groups={[]}
        loading
        lastSeenAt={undefined}
        timelineHref="/explorer/timeline"
        onSeeTimeline={() => {}}
      />,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Recent Activity' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'See Timeline' })).toBeNull();
  });

  it('offers no filter controls', () => {
    renderIt();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});
