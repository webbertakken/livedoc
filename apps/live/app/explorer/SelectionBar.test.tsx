// @vitest-environment jsdom

// docs/specs/013-workspace/explorer-selection.md "Acting on the selection": how many, Move to…, Move to Trash, Clear;
// an action the person may not take is disabled, reachable, and says why.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SelectionBar, SHARED_IN_SELECTION } from './SelectionBar';

afterEach(cleanup);

const bar = (blockedReason: string | null = null) => {
  const handlers = { onMove: vi.fn(), onTrash: vi.fn(), onClear: vi.fn() };
  render(<SelectionBar count={3} blockedReason={blockedReason} {...handlers} />);
  return handlers;
};

describe('SelectionBar', () => {
  it('says how many, politely, and acts on them', () => {
    const { onMove, onTrash, onClear } = bar();
    const count = screen.getByText('3 selected');
    expect(count.getAttribute('aria-live')).toBe('polite');
    expect(screen.getByRole('toolbar', { name: 'Selection' })).toBeTruthy();
    const move = screen.getByRole('button', { name: 'Move to…' });
    fireEvent.click(move);
    expect(onMove).toHaveBeenCalledWith(move);
    fireEvent.click(screen.getByRole('button', { name: 'Move to Trash' }));
    expect(onTrash).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onClear).toHaveBeenCalled();
  });

  it('disables moving and deleting with a shared document in it, reachable and saying why', () => {
    const { onMove, onTrash, onClear } = bar(SHARED_IN_SELECTION);
    for (const name of ['Move to…', 'Move to Trash']) {
      const button = screen.getByRole('button', { name });
      expect(button.getAttribute('aria-disabled')).toBe('true');
      expect(button.hasAttribute('disabled')).toBe(false);
      expect(button.getAttribute('aria-describedby')).toBe('explorer-selection-blocked');
      fireEvent.click(button);
    }
    expect(onMove).not.toHaveBeenCalled();
    expect(onTrash).not.toHaveBeenCalled();
    expect(screen.getByText(SHARED_IN_SELECTION).id).toBe('explorer-selection-blocked');
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onClear).toHaveBeenCalled();
  });
});
