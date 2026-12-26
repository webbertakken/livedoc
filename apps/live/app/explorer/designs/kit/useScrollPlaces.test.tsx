// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  resetHistoryTraversal,
  watchHistoryTraversal,
} from '@/components/primitives/windowed-list/history-traversal';
import { useScrollPlaces } from './useScrollPlaces';

// docs/specs/013-workspace/explorer-structure.md "Back": a place opened starts at its top; Back lands where it was left.
let box: HTMLElement;
const at = (path: string) => window.history.replaceState(null, '', path);
const scrollTo = (top: number) => {
  box.scrollTop = top;
  box.dispatchEvent(new Event('scroll'));
};
/** Back, as the browser does it: the address first, then the event. */
const back = (path: string) => {
  at(path);
  window.dispatchEvent(new PopStateEvent('popstate'));
};

beforeEach(() => {
  resetHistoryTraversal();
  watchHistoryTraversal();
  box = document.createElement('div');
  box.scrollTo = ((_x: number, y: number) => {
    box.scrollTop = y;
  }) as typeof box.scrollTo;
  at('/explorer/folder?id=a');
});
afterEach(cleanup);

const drawn = () => {
  const ref = { current: box };
  return renderHook(({ key }) => useScrollPlaces(key, true, ref), { initialProps: { key: 'a' } });
};

describe('useScrollPlaces', () => {
  it('starts a place at its top, and goes back to where it was left', () => {
    const list = drawn();
    scrollTo(450);
    at('/explorer/all');
    list.rerender({ key: 'root' });
    expect(box.scrollTop).toBe(0);
    back('/explorer/folder?id=a');
    list.rerender({ key: 'a' });
    expect(box.scrollTop).toBe(450);
  });

  it('starts at the top again when the place is opened by a press', () => {
    const list = drawn();
    scrollTo(450);
    at('/explorer/all');
    list.rerender({ key: 'root' });
    at('/explorer/folder?id=a');
    list.rerender({ key: 'a' });
    expect(box.scrollTop).toBe(0);
  });

  it('goes back into a list drawn anew, from a page that had none', () => {
    const list = drawn();
    scrollTo(300);
    list.unmount();
    box.scrollTop = 0;
    back('/explorer/folder?id=a');
    drawn();
    expect(box.scrollTop).toBe(300);
  });
});
