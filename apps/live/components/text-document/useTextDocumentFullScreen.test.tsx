// @vitest-environment jsdom

// docs/specs/034-text-documents/editing-surface.md "Compact and full screen": View > Full screen folds the chrome away
// for the page; Escape or Exit full screen brings it back, the writing given the keys again; counted as it flips.
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const track = vi.fn();
vi.mock('@/lib/telemetry', () => ({
  track: (...args: unknown[]) => {
    track(...args);
  },
}));

const { useTextDocumentFullScreen, FULL_SCREEN_ITEM } = await import('./useTextDocumentFullScreen');

const setup = () => {
  const root = document.createElement('div');
  document.body.append(root);
  const focusWriting = vi.fn();
  const hook = renderHook(() =>
    useTextDocumentFullScreen({ root: { current: root }, focusWriting }),
  );
  return { root, focusWriting, hook };
};

beforeEach(() => {
  track.mockReset();
  document.body.replaceChildren();
});

describe('useTextDocumentFullScreen', () => {
  it('is off as the document opens, and View > Full screen turns it on, counted', () => {
    const { hook } = setup();
    expect(hook.result.current.on).toBe(false);
    expect(hook.result.current.exitButton).toBeNull();
    act(() => hook.result.current.actions[FULL_SCREEN_ITEM]!.run());
    expect(hook.result.current.on).toBe(true);
    expect(track).toHaveBeenCalledWith('UI', 'Toggled', 'TextDocumentFullScreen');
  });

  it('leaves on Escape, giving the writing the keys back', () => {
    const { root, focusWriting, hook } = setup();
    act(() => hook.result.current.actions[FULL_SCREEN_ITEM]!.run());
    const key = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    act(() => {
      root.dispatchEvent(key);
    });
    expect(hook.result.current.on).toBe(false);
    expect(key.defaultPrevented).toBe(true);
    expect(focusWriting).toHaveBeenCalledOnce();
    expect(track).toHaveBeenCalledTimes(2);
  });

  it('leaves Escape to whatever took it first, and to everything else while off', () => {
    const { root, hook } = setup();
    const offKey = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    root.dispatchEvent(offKey);
    expect(offKey.defaultPrevented).toBe(false);
    act(() => hook.result.current.actions[FULL_SCREEN_ITEM]!.run());
    const taken = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    taken.preventDefault();
    act(() => {
      root.dispatchEvent(taken);
    });
    expect(hook.result.current.on).toBe(true);
  });

  it('leaves by its Exit full screen button', () => {
    const { focusWriting, hook } = setup();
    act(() => hook.result.current.actions[FULL_SCREEN_ITEM]!.run());
    render(<>{hook.result.current.exitButton}</>);
    fireEvent.click(screen.getByRole('button', { name: 'Exit full screen' }));
    expect(hook.result.current.on).toBe(false);
    expect(focusWriting).toHaveBeenCalledOnce();
  });

  // The writing's own keymap calls leave() last, after its own Escapes (cropping, the paint roller) had their turn.
  it('leaves the writing’s Escape to the writing’s keys, whose last binding is leave()', () => {
    const { root, hook } = setup();
    expect(hook.result.current.leave()).toBe(false);
    act(() => hook.result.current.actions[FULL_SCREEN_ITEM]!.run());
    const writing = document.createElement('div');
    writing.className = 'ProseMirror';
    root.append(writing);
    act(() => {
      writing.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    });
    expect(hook.result.current.on).toBe(true);
    let left = false;
    act(() => {
      left = hook.result.current.leave();
    });
    expect(left).toBe(true);
    expect(hook.result.current.on).toBe(false);
  });
});
