// @vitest-environment jsdom
// docs/specs/013-workspace/explorer-selection.md "The model" and "Selecting": a drop's arrivals become the selection;
// Escape, a click on empty space, or another place clears it.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  ENTRY_ATTRIBUTE,
  isEmptySpace,
  PANE_ATTRIBUTE,
  useExplorerSelection,
} from './useExplorerSelection';

const press = (key: string, init: KeyboardEventInit = {}) =>
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true, ...init }));
  });

describe('useExplorerSelection', () => {
  it('selects documents together and answers which are selected', () => {
    const { result } = renderHook(() => useExplorerSelection('folder:f1'));
    act(() => result.current.select(['a', 'b']));
    expect(result.current.isSelected('a')).toBe(true);
    expect(result.current.isSelected('c')).toBe(false);
    expect(result.current.size).toBe(2);
  });

  it('clears on Escape, but not on an Escape something else already took', () => {
    const { result } = renderHook(() => useExplorerSelection('all'));
    const before = result.current;
    press('Escape');
    expect(result.current).toBe(before);
    act(() => result.current.select(['a']));
    act(() => {
      const taken = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
      taken.preventDefault();
      window.dispatchEvent(taken);
    });
    expect(result.current.size).toBe(1);
    press('a');
    expect(result.current.size).toBe(1);
    press('Escape');
    expect(result.current.size).toBe(0);
  });

  it("clears on a click on the pane's empty space, not on a document or a control", () => {
    const { result } = renderHook(() => useExplorerSelection('all'));
    const pane = document.createElement('section');
    pane.setAttribute(PANE_ATTRIBUTE, '');
    const entry = document.createElement('li');
    entry.setAttribute(ENTRY_ATTRIBUTE, 'a');
    const inner = document.createElement('span');
    entry.append(inner);
    const button = document.createElement('button');
    const outside = document.createElement('div');
    pane.append(entry, button);
    document.body.append(pane, outside);
    const click = (el: Element) => {
      act(() => {
        el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
    };
    act(() => result.current.select(['a']));
    click(inner);
    click(button);
    click(outside);
    expect(result.current.size).toBe(1);
    click(pane);
    expect(result.current.size).toBe(0);
    pane.remove();
    outside.remove();
  });

  it('reads no element as empty space', () => {
    expect(isEmptySpace(null)).toBe(false);
  });

  it('clears when the place in view changes', () => {
    const { result, rerender } = renderHook(({ place }) => useExplorerSelection(place), {
      initialProps: { place: 'folder:f1' },
    });
    act(() => result.current.select(['a']));
    rerender({ place: 'folder:f1' });
    expect(result.current.size).toBe(1);
    rerender({ place: 'folder:f2' });
    expect(result.current.size).toBe(0);
  });
});
