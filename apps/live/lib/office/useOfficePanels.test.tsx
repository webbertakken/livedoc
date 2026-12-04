// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { track } from '@/lib/telemetry';
import type { OfficePanelSpec } from './office-panels';
import { readOfficePanelWidth, readOpenPanels } from './office-panel-store';
import { useOfficePanels } from './useOfficePanels';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const PANELS: OfficePanelSpec[] = [
  {
    id: 'outline',
    title: 'Outline',
    side: 'left',
    item: 'show-outline',
    alsoItems: ['show-tabs-and-outlines'],
  },
  { id: 'numbers', title: 'Line numbers', side: 'right', item: 'line-numbers', editorsOnly: true },
  { id: 'comments', title: 'Comments', side: 'right', item: 'open-comment-history', review: true },
];

function panels(writes = true) {
  const onFocusDocument = vi.fn();
  const initialProps: { writes: boolean; reviews?: boolean } = { writes };
  const hook = renderHook(
    (props: { writes: boolean; reviews?: boolean }) =>
      useOfficePanels({
        kind: 'TextDocument',
        panels: PANELS,
        onFocusDocument,
        writes: props.writes,
        ...(props.reviews === undefined ? {} : { reviews: props.reviews }),
      }),
    { initialProps },
  );
  return { hook, onFocusDocument };
}

// docs/specs/004-interface-design/office-shell.md "Side panels".
describe('useOfficePanels', () => {
  afterEach(() => localStorage.clear());

  it('opens a panel from its item, checked, remembered, and asks for focus', () => {
    const { hook } = panels();
    expect(hook.result.current.actions['show-outline']!.checked).toBe(false);
    act(() => hook.result.current.actions['show-outline']!.run());
    expect(hook.result.current.open.left).toBe('outline');
    expect(hook.result.current.actions['show-outline']!.checked).toBe(true);
    expect(hook.result.current.focusNonce).toBe(1);
    expect(readOpenPanels('TextDocument', PANELS).left).toBe('outline');
    expect(track).toHaveBeenCalledWith('UI', 'Opened', 'TextDocumentPanelOutline');
  });

  // "Side panels": with nothing remembered for the kind, the kind's first panels; closing one is remembered.
  it("starts with the kind's first panels while nothing is remembered, and remembers them closed", () => {
    const first = () => ({ left: 'outline', right: null });
    const hook = renderHook(() =>
      useOfficePanels({ kind: 'TextDocument', panels: PANELS, onFocusDocument: vi.fn(), first }),
    );
    expect(hook.result.current.open.left).toBe('outline');
    act(() => hook.result.current.close('left'));
    hook.unmount();
    const again = renderHook(() =>
      useOfficePanels({ kind: 'TextDocument', panels: PANELS, onFocusDocument: vi.fn(), first }),
    );
    expect(again.result.current.open.left).toBeNull();
  });

  // "Side panels": a panel's telemetry name is its title's words joined, each capitalised.
  it('opens and closes a panel from any more items it has, all checked alike', () => {
    const { hook } = panels();
    act(() => hook.result.current.actions['show-tabs-and-outlines']!.run());
    expect(hook.result.current.open.left).toBe('outline');
    expect(hook.result.current.actions['show-outline']!.checked).toBe(true);
    expect(hook.result.current.actions['show-tabs-and-outlines']!.checked).toBe(true);
    act(() => hook.result.current.actions['show-outline']!.run());
    expect(hook.result.current.open.left).toBeNull();
    expect(hook.result.current.actions['show-tabs-and-outlines']!.checked).toBe(false);
  });

  it('names a panel of several words to telemetry in capitalised words', () => {
    const { hook } = panels();
    act(() => hook.result.current.actions['line-numbers']!.run());
    expect(track).toHaveBeenCalledWith('UI', 'Opened', 'TextDocumentPanelLineNumbers');
  });

  it("keeps a PDF document's panels apart from a text document's", () => {
    const hook = renderHook(() =>
      useOfficePanels({ kind: 'PdfDocument', panels: PANELS, onFocusDocument: vi.fn() }),
    );
    act(() => hook.result.current.actions['show-outline']!.run());
    expect(track).toHaveBeenCalledWith('UI', 'Opened', 'PdfDocumentPanelOutline');
    expect(readOpenPanels('PdfDocument', PANELS).left).toBe('outline');
    expect(readOpenPanels('TextDocument', PANELS).left).toBeNull();
  });

  // A shortcut that puts focus in a panel: the one open, else the one it names, opened.
  it('reveals a panel: opened where it is closed, focused either way', () => {
    const { hook } = panels();
    act(() => hook.result.current.reveal(PANELS[0]!));
    expect(hook.result.current.open.left).toBe('outline');
    expect(hook.result.current.focusNonce).toBe(1);
    act(() => hook.result.current.reveal(PANELS[0]!));
    expect(hook.result.current.open.left).toBe('outline');
    expect(hook.result.current.focusNonce).toBe(2);
  });

  it('closes it from its item again, giving the document the keyboard back', () => {
    const { hook, onFocusDocument } = panels();
    act(() => hook.result.current.actions['show-outline']!.run());
    act(() => hook.result.current.actions['show-outline']!.run());
    expect(hook.result.current.open.left).toBeNull();
    expect(onFocusDocument).toHaveBeenCalledTimes(1);
    expect(readOpenPanels('TextDocument', PANELS).left).toBeNull();
  });

  it('opens where it was left, without taking focus', () => {
    const first = panels();
    act(() => first.hook.result.current.actions['show-outline']!.run());
    first.hook.unmount();
    const { hook } = panels();
    expect(hook.result.current.open.left).toBe('outline');
    expect(hook.result.current.focusNonce).toBe(0);
  });

  it("offers an Editor's panel only to a session that writes, hidden where it was left open", () => {
    const { hook } = panels();
    act(() => hook.result.current.actions['line-numbers']!.run());
    expect(hook.result.current.open.right).toBe('numbers');
    hook.rerender({ writes: false });
    expect(hook.result.current.actions['line-numbers']).toBeUndefined();
    expect(hook.result.current.actions['show-outline']).toBeDefined();
    expect(hook.result.current.open.right).toBeNull();
    hook.rerender({ writes: true });
    expect(hook.result.current.open.right).toBe('numbers');
  });

  it('offers a review panel only where review is shown, open again where it was left open', () => {
    const { hook, onFocusDocument } = panels();
    act(() => hook.result.current.actions['open-comment-history']!.run());
    expect(hook.result.current.open.right).toBe('comments');
    hook.rerender({ writes: false, reviews: false });
    expect(hook.result.current.actions['open-comment-history']).toBeUndefined();
    expect(hook.result.current.open.right).toBeNull();
    // The focus it held is given back to the document.
    expect(onFocusDocument).toHaveBeenCalledTimes(1);
    hook.rerender({ writes: true, reviews: true });
    expect(hook.result.current.open.right).toBe('comments');
  });

  it('keeps the width once a resize is done', () => {
    const { hook } = panels();
    act(() => hook.result.current.setWidth(420));
    expect(readOfficePanelWidth()).toBe(360);
    act(() => hook.result.current.saveWidth());
    expect(readOfficePanelWidth()).toBe(420);
  });
});
