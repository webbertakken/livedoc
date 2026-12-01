// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useCopyOutGuard } from './useCopyOutGuard';

// docs/specs/013-workspace/copy-out.md "How the editor holds it": held while copying out is off, released when on.

function fire(type: 'copy' | 'cut', target: EventTarget = document.body): boolean {
  const event = new Event(type, { bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

function press(key: string, target: EventTarget = document.body): boolean {
  const event = new KeyboardEvent('keydown', {
    key,
    ctrlKey: true,
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

afterEach(() => document.body.replaceChildren());

describe('useCopyOutGuard', () => {
  it('marks the page and stops copy, cut, print and save while copying out is off', () => {
    const { unmount } = renderHook(() => useCopyOutGuard(false));
    expect(document.documentElement.getAttribute('data-copy-out')).toBe('off');
    expect(fire('copy')).toBe(true);
    expect(fire('cut')).toBe(true);
    expect(press('p')).toBe(true);
    expect(press('s')).toBe(true);
    expect(press('f')).toBe(false);
    unmount();
    expect(document.documentElement.hasAttribute('data-copy-out')).toBe(false);
    expect(fire('copy')).toBe(false);
    expect(press('p')).toBe(false);
  });

  it('lets a field of the person own copy', () => {
    renderHook(() => useCopyOutGuard(false));
    const field = document.body.appendChild(document.createElement('textarea'));
    expect(fire('copy', field)).toBe(false);
  });

  it('holds nothing while copying out is on, and lets go when it turns on', () => {
    const { rerender } = renderHook(({ on }) => useCopyOutGuard(on), {
      initialProps: { on: true },
    });
    expect(document.documentElement.hasAttribute('data-copy-out')).toBe(false);
    expect(fire('copy')).toBe(false);
    rerender({ on: false });
    expect(fire('copy')).toBe(true);
    rerender({ on: true });
    expect(fire('copy')).toBe(false);
  });
});
