// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { MENU_SURFACE_ATTR } from '@livedoc/ui';
import { modalClosed, modalOpened } from '@/lib/modal-guard';
import { claimCanvasKeys } from './document-keys';
import { useDocumentKeys, type DocumentKeysDeps } from './useDocumentKeys';

// The document's keys (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): the core's, on every
// tab; the canvas's keys are not among them, and while the canvas's listen the core's stand aside.

function deps(overrides: Partial<DocumentKeysDeps> = {}) {
  const spies = {
    undo: vi.fn(),
    redo: vi.fn(),
    onOpenSearch: vi.fn(),
    onToggleZen: vi.fn(),
    onCycleEditorMode: vi.fn(),
    onShortcutUsed: vi.fn(),
  };
  const bag: DocumentKeysDeps = {
    enabled: true,
    isReadOnly: false,
    participant: false,
    zenMode: false,
    ...spies,
    ...overrides,
  };
  return { bag, spies };
}

function press(key: string, init: KeyboardEventInit = {}, target: EventTarget = window) {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(e);
  return e;
}

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

describe('the document’s keys', () => {
  it('run undo, redo and search', () => {
    const { bag, spies } = deps();
    renderHook(() => useDocumentKeys(bag));
    expect(press('z', { ctrlKey: true }).defaultPrevented).toBe(true);
    press('z', { ctrlKey: true, shiftKey: true });
    press('y', { ctrlKey: true });
    press('k', { metaKey: true });
    press('.', { metaKey: true });
    expect(spies.undo).toHaveBeenCalledTimes(1);
    expect(spies.redo).toHaveBeenCalledTimes(2);
    expect(spies.onOpenSearch).toHaveBeenCalledTimes(2);
  });

  it('toggle Zen on Z, leave it on Escape, and switch the mode on Shift+D', () => {
    const { bag, spies } = deps();
    const { rerender } = renderHook((b: DocumentKeysDeps) => useDocumentKeys(b), {
      initialProps: bag,
    });
    expect(press('Escape').defaultPrevented).toBe(false);
    expect(spies.onToggleZen).not.toHaveBeenCalled();
    press('z');
    press('D', { shiftKey: true });
    expect(spies.onToggleZen).toHaveBeenCalledTimes(1);
    expect(spies.onCycleEditorMode).toHaveBeenCalledTimes(1);
    rerender({ ...bag, zenMode: true });
    expect(press('Escape').defaultPrevented).toBe(true);
    expect(spies.onToggleZen).toHaveBeenCalledTimes(2);
  });

  it('leave Shift+D to the browser where no mode switch is offered', () => {
    const { bag } = deps({ onCycleEditorMode: null });
    renderHook(() => useDocumentKeys(bag));
    expect(press('D', { shiftKey: true }).defaultPrevented).toBe(false);
  });

  it('give a Viewer search and Zen, never undo', () => {
    const { bag, spies } = deps({ isReadOnly: true });
    renderHook(() => useDocumentKeys(bag));
    expect(press('z', { ctrlKey: true }).defaultPrevented).toBe(false);
    press('k', { ctrlKey: true });
    press('z');
    expect(spies.undo).not.toHaveBeenCalled();
    expect(spies.onOpenSearch).toHaveBeenCalledTimes(1);
    expect(spies.onToggleZen).toHaveBeenCalledTimes(1);
  });

  it('give a Participant undo and redo', () => {
    const { bag, spies } = deps({ isReadOnly: true, participant: true });
    renderHook(() => useDocumentKeys(bag));
    press('z', { ctrlKey: true });
    press('y', { ctrlKey: true });
    expect(spies.undo).toHaveBeenCalledTimes(1);
    expect(spies.redo).toHaveBeenCalledTimes(1);
  });

  it.each(['r', 'n', 'k', 'v', 'Delete', 'ArrowLeft', '1'])(
    'leave the canvas’s %s alone',
    (key) => {
      const { bag, spies } = deps();
      renderHook(() => useDocumentKeys(bag));
      expect(press(key).defaultPrevented).toBe(false);
      expect(spies.onShortcutUsed).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['a', {}],
    ['d', {}],
    ['=', {}],
    ['c', {}],
  ])('leave the canvas’s chord Cmd+%s alone', (key) => {
    const { bag } = deps();
    renderHook(() => useDocumentKeys(bag));
    expect(press(key, { metaKey: true }).defaultPrevented).toBe(false);
  });

  it('count each key they act on for the power user offer', () => {
    const { bag, spies } = deps();
    renderHook(() => useDocumentKeys(bag));
    press('z');
    press('r');
    expect(spies.onShortcutUsed).toHaveBeenCalledTimes(1);
  });

  it('stand down in a text field, a dialog, a menu, for a claimed key, and when switched off', () => {
    const { bag, spies } = deps();
    const { rerender } = renderHook((b: DocumentKeysDeps) => useDocumentKeys(b), {
      initialProps: bag,
    });
    const input = document.body.appendChild(document.createElement('input'));
    press('z', {}, input);
    press('z', { ctrlKey: true }, input);
    const menu = document.body.appendChild(document.createElement('div'));
    menu.setAttribute(MENU_SURFACE_ATTR, '');
    const item = menu.appendChild(document.createElement('button'));
    item.setAttribute('role', 'menuitem');
    press('z', {}, item);
    modalOpened();
    press('z');
    modalClosed();
    const claimed = new KeyboardEvent('keydown', { key: 'z', bubbles: true, cancelable: true });
    claimed.preventDefault();
    window.dispatchEvent(claimed);
    rerender({ ...bag, enabled: false });
    press('z');
    expect(spies.onToggleZen).not.toHaveBeenCalled();
    expect(spies.undo).not.toHaveBeenCalled();
  });

  it('stand aside while the canvas’s keys listen, and come back when they stop', () => {
    const { bag, spies } = deps();
    renderHook(() => useDocumentKeys(bag));
    const release = claimCanvasKeys();
    expect(press('z').defaultPrevented).toBe(false);
    press('z', { ctrlKey: true });
    expect(spies.onToggleZen).not.toHaveBeenCalled();
    expect(spies.undo).not.toHaveBeenCalled();
    release();
    press('z');
    expect(spies.onToggleZen).toHaveBeenCalledTimes(1);
  });
});
