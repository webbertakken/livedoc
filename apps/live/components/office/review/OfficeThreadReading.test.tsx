// @vitest-environment jsdom
// docs/specs/035-pdf-documents/comments.md "Threads" (an Unread chip, Mark as unread) and "The comments panel" (Tick and
// ⇧K on a selected card); a card that keeps no reading hears ⇧K as K, as a text document's does.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OfficeThreadCard, threadCardKey } from './OfficeThreadCard';
import type { OfficeThreadReadingState } from './OfficeThreadReading';

afterEach(cleanup);

const THREAD = {
  id: 't',
  resolved: false,
  comments: [
    { id: 'c', text: 'Why?', at: 1, author: { key: 'them', name: 'Kim', colour: '#123' } },
  ],
};

function card(reading?: OfficeThreadReadingState) {
  const onStep = vi.fn();
  render(
    <OfficeThreadCard
      thread={THREAD}
      label="Comment by Kim"
      selected
      commenter={null}
      onSelect={vi.fn()}
      onReply={vi.fn()}
      onEdit={vi.fn()}
      onRemove={vi.fn()}
      onResolve={vi.fn()}
      onStep={onStep}
      onExit={vi.fn()}
      onReact={vi.fn()}
      names={new Map()}
      reading={reading}
    />,
  );
  return { onStep, group: screen.getByRole('group', { name: 'Comment by Kim' }) };
}

describe('a card’s reading', () => {
  it('shows Unread, and Tick pressed while ticked, with no Mark as unread while unread', () => {
    const onTick = vi.fn();
    card({ unread: true, ticked: true, onTick });
    expect(screen.getByText('Unread')).toBeTruthy();
    const tick = screen.getByRole('button', { name: 'Tick' });
    expect(tick.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(tick);
    expect(onTick).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Mark as unread' })).toBeNull();
  });

  it('marks a read thread unread', () => {
    const onMarkUnread = vi.fn();
    card({ unread: false, ticked: false, onTick: vi.fn(), onMarkUnread });
    expect(screen.queryByText('Unread')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Mark as unread' }));
    expect(onMarkUnread).toHaveBeenCalled();
  });

  it('ticks by ⇧K on the card, and names the key', () => {
    const onTick = vi.fn();
    const { group, onStep } = card({ unread: false, ticked: false, onTick });
    expect(group.getAttribute('aria-keyshortcuts')).toBe('J K U Shift+K');
    fireEvent.keyDown(group, { key: 'K', shiftKey: true });
    expect(onTick).toHaveBeenCalled();
    expect(onStep).not.toHaveBeenCalled();
  });

  it('hears ⇧K as K on a card that keeps no reading', () => {
    const { group, onStep } = card();
    expect(group.getAttribute('aria-keyshortcuts')).toBe('J K U');
    fireEvent.keyDown(group, { key: 'K', shiftKey: true });
    expect(onStep).toHaveBeenCalledWith(false);
  });
});

describe('threadCardKey', () => {
  const press = (key: string, shiftKey = false) =>
    threadCardKey({ key, shiftKey, metaKey: false, ctrlKey: false, altKey: false });

  it('reads ⇧K as the tick and K as the previous thread', () => {
    expect(press('K', true)).toBe('tick');
    expect(press('k')).toBe('previous');
  });
});
