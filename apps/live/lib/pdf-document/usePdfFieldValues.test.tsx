// @vitest-environment jsdom
// fields.md "Filling": a value filled shows on the page for everyone: whoever filled it, the engine is told every
// value and the pages are drawn again; "Telemetry and observability": `[pdf] field-values-failed`.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PdfChange, PdfLiveChanges, type FieldValue } from '@livedoc/pdf-documents';
import type { BlobKey } from '@livedoc/document';
import { debugLog } from '@/lib/debug-log';
import { usePdfFieldValues } from './usePdfFieldValues';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const value = (field: string, given: string): FieldValue => ({
  field,
  value: given,
  by: 'Ada',
  at: 1,
});

describe('usePdfFieldValues', () => {
  it('tells the engine nothing while nothing is filled, and keeps the pages’ key empty', async () => {
    const doc = PdfLiveChanges.load();
    const engine = { showFieldValues: vi.fn(async () => 0) };
    const { result } = renderHook(() => usePdfFieldValues(engine, doc));
    await act(async () => {});
    expect(engine.showFieldValues).not.toHaveBeenCalled();
    expect(result.current).toBe('');
  });

  it('tells the engine every value as any is filled or taken back, and changes the key once it has', async () => {
    const doc = PdfLiveChanges.load();
    const engine = { showFieldValues: vi.fn(async () => 0) };
    const { result } = renderHook(() => usePdfFieldValues(engine, doc));
    await act(async () => {
      PdfChange.apply(doc, PdfChange.fill(value('city', 'Leiden')));
    });
    expect(engine.showFieldValues).toHaveBeenLastCalledWith([value('city', 'Leiden')], new Map());
    const first = result.current;
    expect(first).not.toBe('');
    await act(async () => {
      PdfChange.apply(doc, PdfChange.clearField('city'));
    });
    expect(engine.showFieldValues).toHaveBeenLastCalledWith([], new Map());
    expect(result.current).not.toBe(first);
  });

  it('tells the engine the values already filled as it opens', async () => {
    const doc = PdfLiveChanges.load();
    PdfChange.apply(doc, PdfChange.fill(value('city', 'Leiden')));
    const engine = { showFieldValues: vi.fn(async () => 0) };
    renderHook(() => usePdfFieldValues(engine, doc));
    await act(async () => {});
    expect(engine.showFieldValues).toHaveBeenCalledWith([value('city', 'Leiden')], new Map());
  });

  // fields.md "Picture fields": each picture a value names is read from the document, once, and handed to the engine.
  it('reads each picture a value names once, and leaves out one that cannot be read', async () => {
    const doc = PdfLiveChanges.load();
    const photo = { key: 'a'.repeat(64) as BlobKey, type: 'png' as const, width: 4, height: 4 };
    const lost = { ...photo, key: 'b'.repeat(64) as BlobKey };
    const bytes = new Uint8Array([1, 2, 3]);
    const readPicture = vi.fn(async (key: BlobKey) => {
      if (key === lost.key) throw new Error('gone');
      return bytes;
    });
    const engine = { showFieldValues: vi.fn(async () => 0) };
    renderHook(() => usePdfFieldValues(engine, doc, readPicture));
    await act(async () => {
      PdfChange.apply(doc, PdfChange.fill({ ...value('photo', ''), picture: photo }));
      PdfChange.apply(doc, PdfChange.fill({ ...value('badge', ''), picture: lost }));
    });
    expect(engine.showFieldValues).toHaveBeenLastCalledWith(
      expect.any(Array),
      new Map([[photo.key, bytes]]),
    );
    expect(readPicture.mock.calls.filter(([key]) => key === photo.key)).toHaveLength(1);
    expect(debugLog).toHaveBeenCalledWith('[pdf] picture-read-failed key=bbbbbbbb', 'Error: gone');
  });

  it('logs an engine that could not be told', async () => {
    const doc = PdfLiveChanges.load();
    PdfChange.apply(doc, PdfChange.fill(value('city', 'Leiden')));
    const engine = { showFieldValues: vi.fn(async () => Promise.reject(new Error('stopped'))) };
    const { result } = renderHook(() => usePdfFieldValues(engine, doc));
    await act(async () => {});
    expect(debugLog).toHaveBeenCalledWith('[pdf] field-values-failed reason=Error: stopped');
    expect(result.current).toBe('');
  });
});
