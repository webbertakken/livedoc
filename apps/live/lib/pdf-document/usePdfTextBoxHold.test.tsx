// @vitest-environment jsdom
// A box typed in held for its typist (docs/specs/035-pdf-documents/editing-text.md "Together").
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TextBox, TextBoxLaidOut } from '@livedoc/pdf-documents';
import { PDF_TEXT_BOX_HOLD_MS } from './pdf-text-box-hold';
import { PdfTextCaretStore } from './pdf-text-caret-store';
import { usePdfTextBoxHold } from './usePdfTextBoxHold';

const pages = [{ name: 'p:0' }];
const box = { fragments: [12] } as unknown as TextBox;
const at = { page: 0, box, start: 0, end: 0, laid: {} as TextBoxLaidOut };

describe('usePdfTextBoxHold', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('holds the caret’s box from its placing, each key holding it again, until the hold passes', () => {
    const caret = PdfTextCaretStore.create();
    const { result } = renderHook(() => usePdfTextBoxHold(caret, pages));
    expect(result.current).toBeNull();
    act(() => caret.set(at));
    expect(result.current).toEqual({ page: 'p:0', name: 'o:12' });
    act(() => {
      vi.advanceTimersByTime(PDF_TEXT_BOX_HOLD_MS - 1_000);
    });
    act(() => caret.keyed());
    act(() => {
      vi.advanceTimersByTime(PDF_TEXT_BOX_HOLD_MS - 1);
    });
    expect(result.current).toEqual({ page: 'p:0', name: 'o:12' });
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBeNull();
    // A key after the hold passed holds the box again.
    act(() => caret.keyed());
    expect(result.current).toEqual({ page: 'p:0', name: 'o:12' });
  });

  it('lets go as the caret leaves, and keeps the very value while the caret moves', () => {
    const caret = PdfTextCaretStore.create();
    const { result } = renderHook(() => usePdfTextBoxHold(caret, pages));
    act(() => caret.set(at));
    const first = result.current;
    act(() => caret.set({ ...at, start: 1, end: 1 }));
    expect(result.current).toBe(first);
    act(() => caret.set(null));
    expect(result.current).toBeNull();
  });
});
