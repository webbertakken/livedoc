import { describe, expect, it, vi } from 'vitest';
import type { TextBox, TextBoxLaidOut } from '@livedoc/pdf-documents';
import { PdfTextCaretStore } from './pdf-text-caret-store';

// editing-text.md "Formatting": the caret's box, told to whatever formats it, and its field focused again after.
describe('PdfTextCaretStore', () => {
  const box = { fragments: [3] } as unknown as TextBox;
  const at = { page: 1, box, start: 0, end: 2, laid: {} as TextBoxLaidOut };

  it('tells its listeners where the caret moved, once per move, and when it left its box', () => {
    const store = PdfTextCaretStore.create();
    const heard = vi.fn();
    const stop = store.subscribe(heard);
    store.set(at);
    store.set({ ...at });
    expect(heard).toHaveBeenCalledTimes(1);
    expect(store.get()).toBe(at);
    store.set(null);
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    store.set(at);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('focuses the field of the page that holds the caret, and nothing once it lets go', () => {
    const store = PdfTextCaretStore.create();
    const focus = vi.fn();
    const release = store.onRefocus(focus);
    store.refocus();
    release();
    store.refocus();
    expect(focus).toHaveBeenCalledTimes(1);
    // A page letting go after another took the caret leaves the other's be.
    const first = store.onRefocus(focus);
    const other = vi.fn();
    store.onRefocus(other);
    first();
    store.refocus();
    expect(other).toHaveBeenCalledTimes(1);
    // A format that put new words in the box says where the caret stands in them (editing-text.md "Lists").
    store.refocus({ value: '• a', start: 3, end: 3 });
    expect(other).toHaveBeenLastCalledWith({ value: '• a', start: 3, end: 3 });
  });
});

// editing-text.md "Together": the hold starts as the caret is placed in a box, and every key with it there again.
describe('PdfTextCaretStore keyed', () => {
  const box = { fragments: [3] } as unknown as TextBox;
  const other = { fragments: [8] } as unknown as TextBox;
  const at = { page: 1, box, start: 0, end: 0, laid: {} as TextBoxLaidOut };

  it('starts the clock as the caret is placed in a box, and not as it moves within it', () => {
    let now = 1_000;
    const store = PdfTextCaretStore.create(() => now);
    expect(store.keyedAt()).toBeNull();
    store.set(at);
    expect(store.keyedAt()).toBe(1_000);
    now = 2_000;
    store.set({ ...at, start: 1, end: 1 });
    expect(store.keyedAt()).toBe(1_000);
    store.set({ ...at, box: other });
    expect(store.keyedAt()).toBe(2_000);
    now = 3_000;
    store.set({ ...at, box: other, page: 2 });
    expect(store.keyedAt()).toBe(3_000);
  });

  it('starts it again at each key, telling its listeners, and forgets it as the caret leaves', () => {
    let now = 1_000;
    const store = PdfTextCaretStore.create(() => now);
    const heard = vi.fn();
    store.subscribe(heard);
    store.keyed();
    expect(store.keyedAt()).toBeNull();
    expect(heard).not.toHaveBeenCalled();
    store.set(at);
    now = 4_000;
    store.keyed();
    expect(store.keyedAt()).toBe(4_000);
    expect(heard).toHaveBeenCalledTimes(2);
    store.set(null);
    expect(store.keyedAt()).toBeNull();
  });
});
