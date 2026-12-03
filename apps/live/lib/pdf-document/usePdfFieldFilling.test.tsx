// @vitest-environment jsdom
// fields.md "Filling" (a value filled read as it changes), "Share roles" (a session that reviews fills, in Reviewing
// and Editing; a Viewer and Viewing fill nothing).
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PageName, PdfChange, PdfLiveChanges, type PageField } from '@livedoc/pdf-documents';
import { pdfUndo } from './pdf-undo';
import { usePdfFieldFilling } from './usePdfFieldFilling';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

// Highlight fields and the tab order, which these tests do not move through.
const MOVES = { highlight: true, tab: () => false };

const city = { name: 'city', type: 'text', value: '' } as PageField;

function readyOf() {
  const doc = PdfLiveChanges.load();
  return {
    doc,
    ready: {
      binding: { doc },
      undo: pdfUndo(doc),
      pages: [{ name: PageName.ofObject(3) }],
    } as never,
  };
}

describe('usePdfFieldFilling', () => {
  it('reads the values filled as anyone fills one', () => {
    const { ready, doc } = readyOf();
    const { result } = renderHook(() =>
      usePdfFieldFilling({
        ready,
        marking: true,
        author: 'Ada',
        authorKey: null,
        focusPages: () => {},
        ...MOVES,
      }),
    );
    expect(result.current!.filled.size).toBe(0);
    act(() => {
      PdfChange.apply(doc, PdfChange.fill({ field: 'city', value: 'Leiden', by: 'Grace', at: 1 }));
    });
    expect(result.current!.filled.get('city')).toMatchObject({ value: 'Leiden', by: 'Grace' });
  });

  it('fills as the session’s author while it marks', () => {
    const { ready, doc } = readyOf();
    const { result } = renderHook(() =>
      usePdfFieldFilling({
        ready,
        marking: true,
        author: 'Ada',
        authorKey: null,
        focusPages: () => {},
        ...MOVES,
      }),
    );
    act(() => {
      expect(result.current!.fill(0, city, 'Leiden', '')).toBe(true);
    });
    expect(PdfLiveChanges.fieldValues(doc)).toEqual([
      expect.objectContaining({ field: 'city', value: 'Leiden', by: 'Ada' }),
    ]);
    expect(result.current!.filling).toBe(true);
  });

  it('fills nothing while the session does not mark', () => {
    const { ready, doc } = readyOf();
    const { result } = renderHook(() =>
      usePdfFieldFilling({
        ready,
        marking: false,
        author: 'Ada',
        authorKey: null,
        focusPages: () => {},
        ...MOVES,
      }),
    );
    expect(result.current!.filling).toBe(false);
    expect(result.current!.fill(0, city, 'Leiden', '')).toBe(false);
    expect(PdfLiveChanges.fieldValues(doc)).toEqual([]);
  });

  it('is nothing before the PDF is open', () => {
    const { result } = renderHook(() =>
      usePdfFieldFilling({
        ready: null,
        marking: true,
        author: 'Ada',
        authorKey: null,
        focusPages: () => {},
        ...MOVES,
      }),
    );
    expect(result.current).toBeNull();
  });
});
