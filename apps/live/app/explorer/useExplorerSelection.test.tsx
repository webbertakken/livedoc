// @vitest-environment jsdom

// docs/specs/013-workspace/explorer-selection.md "The model" and "Selecting": the selection of the place in view, of
// the documents it lists; gestures change it; Escape, a click on empty space, or another place clears it.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { track } from '@/lib/telemetry';
import {
  ENTRY_ATTRIBUTE,
  isEmptySpace,
  PANE_ATTRIBUTE,
  useExplorerSelection,
} from './useExplorerSelection';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const LISTED = ['a', 'b', 'c', 'd'];
const setUp = (place = 'all', listed: readonly string[] = LISTED) =>
  renderHook(({ p, l }) => useExplorerSelection(p, l), { initialProps: { p: place, l: listed } });

const press = (key: string, init: KeyboardEventInit = {}, target: EventTarget = window) =>
  act(() => {
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true, ...init }),
    );
  });

let pane: HTMLElement;
beforeEach(() => {
  pane = document.createElement('section');
  pane.setAttribute(PANE_ATTRIBUTE, '');
  document.body.append(pane);
});
afterEach(() => {
  pane.remove();
  vi.clearAllMocks();
});

describe('useExplorerSelection', () => {
  it('leaves select all to the browser, and to a list beside it, when it lists nothing', () => {
    const none = setUp('empty', []);
    const beside = setUp();
    press('a', { ctrlKey: true }, pane);
    expect(none.result.current.size).toBe(0);
    expect(beside.result.current.ids).toEqual(LISTED);
  });

  it('selects documents together, answering only those still listed, in list order', () => {
    const { result } = setUp();
    act(() => result.current.select(['c', 'a', 'gone']));
    expect(result.current.isSelected('a')).toBe(true);
    expect(result.current.isSelected('b')).toBe(false);
    expect(result.current.ids).toEqual(['a', 'c']);
    expect(result.current.size).toBe(2);
  });

  // "A document that leaves the list (moved, deleted, filtered out) leaves the selection."
  it('lets a document that leaves the list leave the selection, so it comes back unselected', () => {
    const hook = setUp();
    act(() => hook.result.current.select(['a', 'b', 'c']));
    hook.rerender({ p: 'all', l: ['a', 'd'] });
    expect(hook.result.current.ids).toEqual(['a']);
    hook.rerender({ p: 'all', l: LISTED });
    expect(hook.result.current.ids).toEqual(['a']);
    expect(hook.result.current.isSelected('b')).toBe(false);
    const before = hook.result.current;
    hook.rerender({ p: 'all', l: ['a', 'b', 'c'] });
    expect(hook.result.current.ids).toEqual(before.ids);
  });

  it('keeps documents selected before they are listed, as the arrivals of a drop are', () => {
    const hook = setUp('all', ['a']);
    act(() => hook.result.current.select(['a', 'new']));
    hook.rerender({ p: 'all', l: ['a', 'new'] });
    expect(hook.result.current.ids).toEqual(['a', 'new']);
  });

  it('selects one alone, toggles, and selects a range from the anchor', () => {
    const { result } = setUp();
    act(() => result.current.only('b'));
    expect(result.current.ids).toEqual(['b']);
    act(() => result.current.range('d', 'Pointer'));
    expect(result.current.ids).toEqual(['b', 'c', 'd']);
    act(() => result.current.toggle('c', 'Pointer'));
    expect(result.current.ids).toEqual(['b', 'd']);
  });

  it('tells a document picked by a gesture of its own from one a press selected on its way', () => {
    const { result } = setUp();
    expect(result.current.picked).toBe(false);
    act(() => result.current.only('b'));
    expect(result.current.picked).toBe(false);
    act(() => result.current.toggle('c', 'Pointer'));
    expect(result.current.picked).toBe(true);
    act(() => result.current.toggle('c', 'Pointer'));
    expect(result.current.ids).toEqual(['b']);
    expect(result.current.picked).toBe(true);
    act(() => result.current.clear());
    expect(result.current.picked).toBe(false);
  });

  it('counts a selection that reaches two documents once, by how it got there', () => {
    const { result } = setUp();
    act(() => result.current.only('a'));
    expect(track).not.toHaveBeenCalled();
    act(() => result.current.toggle('b', 'Pointer'));
    act(() => result.current.toggle('c', 'Pointer'));
    expect(vi.mocked(track).mock.calls).toEqual([['Explorer', 'Selected', 'Selection.Pointer']]);
    act(() => result.current.clear());
    act(() => result.current.select(['a', 'b'], 'Drop'));
    expect(track).toHaveBeenLastCalledWith('Explorer', 'Selected', 'Selection.Drop');
  });

  it('selects every listed document on Ctrl/Cmd+A in the pane, not in a field or outside it', () => {
    const { result } = setUp();
    const field = document.createElement('input');
    field.type = 'text';
    const box = document.createElement('input');
    box.type = 'checkbox';
    const area = document.createElement('textarea');
    const select = document.createElement('select');
    const editable = document.createElement('div');
    editable.contentEditable = 'true';
    pane.append(field, box, area, select, editable);
    for (const target of [field, area, select, document.body])
      press('a', { ctrlKey: true }, target);
    // jsdom reads no isContentEditable; the property is the browser's.
    Object.defineProperty(editable, 'isContentEditable', { value: true });
    press('a', { ctrlKey: true }, editable);
    expect(result.current.size).toBe(0);
    press('a', { metaKey: true }, box);
    expect(result.current.ids).toEqual(LISTED);
    expect(track).toHaveBeenCalledWith('Explorer', 'Selected', 'Selection.Keyboard');
    act(() => result.current.clear());
    press('A', { ctrlKey: true }, pane);
    expect(result.current.size).toBe(4);
    press('a', {}, pane);
    expect(result.current.size).toBe(4);
  });

  it('clears on Escape, but not on a key something else already took', () => {
    const { result } = setUp();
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
    press('Escape');
    expect(result.current.size).toBe(0);
  });

  it("clears on a click on the pane's empty space, not on a document or a control", () => {
    const { result } = setUp();
    const entry = document.createElement('li');
    entry.setAttribute(ENTRY_ATTRIBUTE, 'a');
    const inner = document.createElement('span');
    entry.append(inner);
    const button = document.createElement('button');
    const outside = document.createElement('div');
    pane.append(entry, button);
    document.body.append(outside);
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
    outside.remove();
  });

  it('reads no element as empty space', () => {
    expect(isEmptySpace(null)).toBe(false);
  });

  it('clears when the place in view changes', () => {
    const { result, rerender } = setUp('folder:f1');
    act(() => result.current.select(['a']));
    rerender({ p: 'folder:f1', l: LISTED });
    expect(result.current.size).toBe(1);
    rerender({ p: 'folder:f2', l: LISTED });
    expect(result.current.size).toBe(0);
  });

  it('lists nothing selected where no documents are listed', () => {
    const { result } = renderHook(() => useExplorerSelection('all'));
    act(() => result.current.select(['a']));
    expect(result.current.size).toBe(0);
    expect(result.current.isSelected('a')).toBe(true);
  });
});
