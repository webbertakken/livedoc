// @vitest-environment jsdom

// What the room refused, told where it was written (docs/specs/034-text-documents/live-editing-and-storage.md "Refused
// edits").
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DroppedSource } from '@/lib/live-tab/live-tab-room-binding';
import type { DroppedChanges } from '@/lib/live-tab/live-tab-settling';
import { TextDocumentDroppedNotice } from './TextDocumentDroppedNotice';

afterEach(cleanup);

const sourceOf = (first: DroppedChanges | null) => {
  let dropped = first;
  const listeners = new Set<() => void>();
  const say = (next: DroppedChanges | null) => {
    dropped = next;
    for (const listener of listeners) listener();
  };
  const source: DroppedSource = {
    get: () => dropped,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    putAway: () => say(null),
  };
  return { source, say };
};
const clipboard = (writeText: () => Promise<void>) =>
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

describe('TextDocumentDroppedNotice', () => {
  it('writes into a status that was there already, so a screen reader hears it', () => {
    const { source, say } = sourceOf(null);
    render(<TextDocumentDroppedNotice source={source} onPutAway={() => {}} />);
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('');
    act(() => say({ refusal: 'level_too_low', words: ['Rent rose.'] }));
    expect(screen.getAllByRole('status')[0]).toBe(status);
    expect(status.textContent).toBe(
      'Something you wrote couldn’t be saved, so it’s no longer in the document. Copy it if you want to keep it.',
    );
    expect(screen.getByLabelText('What you wrote').textContent).toBe('Rent rose.');
  });

  it('copies the words, each stretch on its own line', async () => {
    const writeText = vi.fn(async () => {});
    clipboard(writeText);
    const { source } = sourceOf({ refusal: 'level_too_low', words: ['One', 'Two'] });
    render(<TextDocumentDroppedNotice source={source} onPutAway={() => {}} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy' })));
    expect(writeText).toHaveBeenCalledWith('One\nTwo');
    expect(screen.getByText('Copied')).toBeTruthy();
  });

  it('selects the words when the browser refuses the copy', async () => {
    clipboard(() => Promise.reject(new Error('denied')));
    const { source } = sourceOf({ refusal: 'level_too_low', words: ['One'] });
    render(<TextDocumentDroppedNotice source={source} onPutAway={() => {}} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy' })));
    expect(screen.getByText('Select it and copy it yourself')).toBeTruthy();
    expect(window.getSelection()?.toString()).toBe('One');
  });

  it('says a change without words was put back, with nothing to copy, and goes when it is put away', () => {
    const { source } = sourceOf({ refusal: 'level_too_low', words: [] });
    const onPutAway = vi.fn();
    render(<TextDocumentDroppedNotice source={source} onPutAway={onPutAway} />);
    expect(screen.getAllByRole('status')[0]!.textContent).toBe(
      'Something you changed couldn’t be saved, so it’s back as it was.',
    );
    expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.getByRole('status').textContent).toBe('');
    expect(onPutAway).toHaveBeenCalled();
  });

  it('names the limit a change passed', () => {
    const { source } = sourceOf({ refusal: 'state', words: ['Long'] });
    render(<TextDocumentDroppedNotice source={source} onPutAway={() => {}} />);
    expect(screen.getAllByRole('status')[0]!.textContent).toMatch(
      /^This text document has reached its size limit\. Something you wrote/,
    );
  });

  it('says nothing for a state no room keeps', () => {
    render(<TextDocumentDroppedNotice source={null} onPutAway={() => {}} />);
    expect(screen.getByRole('status').textContent).toBe('');
  });
});
