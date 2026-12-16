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
  });
});
