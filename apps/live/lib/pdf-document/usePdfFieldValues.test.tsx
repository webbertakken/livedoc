// @vitest-environment jsdom
// fields.md "Filling": a value filled shows on the page for everyone: whoever filled it, the engine is told every
// value and the pages are drawn again; "Telemetry and observability": `[pdf] field-values-failed`.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PdfChange, PdfLiveChanges, type FieldValue } from '@livedoc/pdf-documents';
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
    expect(engine.showFieldValues).toHaveBeenLastCalledWith([value('city', 'Leiden')]);
    const first = result.current;
    expect(first).not.toBe('');
    await act(async () => {
      PdfChange.apply(doc, PdfChange.clearField('city'));
    });
    expect(engine.showFieldValues).toHaveBeenLastCalledWith([]);
    expect(result.current).not.toBe(first);
  });

  it('tells the engine the values already filled as it opens', async () => {
    const doc = PdfLiveChanges.load();
    PdfChange.apply(doc, PdfChange.fill(value('city', 'Leiden')));
    const engine = { showFieldValues: vi.fn(async () => 0) };
    renderHook(() => usePdfFieldValues(engine, doc));
    await act(async () => {});
    expect(engine.showFieldValues).toHaveBeenCalledWith([value('city', 'Leiden')]);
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
