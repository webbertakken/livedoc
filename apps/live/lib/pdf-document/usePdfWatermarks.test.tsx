// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "A watermark": an Editor's in Editing; Add opens the defaults and
// writes the watermark as one step, drawn by the engine; Update and Remove act on one, another program's included,
// each said politely and counted.
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PDF_WATERMARKS_MAX,
  PageName,
  PdfLiveChanges,
  WATERMARK_OTHERS,
  Watermark,
  type WatermarkSet,
  type WatermarkTextSet,
} from '@livedoc/pdf-documents';
import {
  INSERT_WATERMARK_ADD,
  INSERT_WATERMARK_REMOVE,
  INSERT_WATERMARK_UPDATE,
} from './pdf-menus';
import { PdfWatermarkCopy } from './pdf-watermark';
import { pdfUndo } from './pdf-undo';
import { usePdfWatermarks } from './usePdfWatermarks';

const { debugLog, track } = vi.hoisted(() => ({ debugLog: vi.fn(), track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));
vi.mock('@/lib/telemetry', () => ({ track }));

afterEach(() => vi.clearAllMocks());

const set = (over: Partial<WatermarkTextSet> = {}): WatermarkTextSet => ({
  ...Watermark.defaults('Arimo'),
  text: 'DRAFT',
  added: 1,
  ...over,
});

function readyOf(file: ReadonlyMap<string, WatermarkSet> = new Map(), otherPages = 0) {
  const doc = PdfLiveChanges.load();
  const engine = {
    watermarks: vi.fn(async () => ({ sets: file, unreadable: 0 })),
    artifactsFound: vi.fn(async () => ({ headers: 0, watermarks: otherPages, backgrounds: 0 })),
    showWatermarks: vi.fn(async () => {}),
  };
  const ready = {
    binding: { doc },
    undo: pdfUndo(doc),
    storedFile: 'blob-1',
    pages: [3, 5].map((n) => ({
      name: PageName.ofObject(n),
      rotation: 0,
      width: 595,
      height: 842,
      label: null,
    })),
    engine,
  } as never;
  return { doc, engine, ready };
}

const opened = (ready: never, editing = true) =>
  renderHook(() => usePdfWatermarks({ ready, editing }));

describe('Add', () => {
  it('is an Editor’s in Editing, Update and Remove only where one stands', () => {
    const { ready } = readyOf();
    expect(Object.keys(opened(ready, false).result.current.actions)).toEqual([]);
    expect(Object.keys(opened(ready).result.current.actions)).toEqual([INSERT_WATERMARK_ADD]);
  });

  it('opens the defaults and writes the watermark as one step, counted', async () => {
    const { doc, engine, ready } = readyOf();
    const { result } = opened(ready);
    act(() => result.current.actions[INSERT_WATERMARK_ADD]!.run());
    const view = result.current.view;
    if (view.phase !== 'editing') throw new Error('not editing');
    act(() => result.current.change({ ...view.form, text: 'COPY' }));
    act(() => result.current.write());
    const written = [...PdfLiveChanges.watermarks(doc).values()];
    expect(written).toEqual([expect.objectContaining({ text: 'COPY', turn: 45, opacity: 50 })]);
    expect(result.current.said).toBe(PdfWatermarkCopy.added);
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Watermark');
    expect(debugLog).toHaveBeenCalledWith('[pdf] watermark op=added count=1');
    await waitFor(() => expect(engine.showWatermarks).toHaveBeenCalled());
  });

  it('is refused past the most watermarks, said', async () => {
    const file = new Map(
      Array.from({ length: PDF_WATERMARKS_MAX }, (_, at) => [`f${at}`, set({ added: at })]),
    );
    const { ready } = readyOf(file);
    const { result } = opened(ready);
    await waitFor(() => expect(result.current.sets).toHaveLength(PDF_WATERMARKS_MAX));
    act(() => result.current.actions[INSERT_WATERMARK_ADD]!.run());
    expect(result.current.view.phase).toBe('closed');
    expect(result.current.said).toBe(PdfWatermarkCopy.tooMany);
  });
});

describe('Update and Remove', () => {
  it('update the only one at once, and remove it as one step', async () => {
    const { doc, ready } = readyOf(new Map([['f1', set()]]));
    const { result } = opened(ready);
    await waitFor(() => expect(result.current.sets).toHaveLength(1));
    act(() => result.current.actions[INSERT_WATERMARK_UPDATE]!.run());
    const view = result.current.view;
    if (view.phase !== 'editing') throw new Error('not editing');
    expect(view.form.text).toBe('DRAFT');
    act(() => result.current.change({ ...view.form, opacity: '20' }));
    act(() => result.current.write());
    expect(PdfLiveChanges.watermarks(doc).get('f1')).toMatchObject({ opacity: 20, added: 1 });
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Watermark');
    act(() => result.current.actions[INSERT_WATERMARK_REMOVE]!.run());
    expect([...PdfLiveChanges.watermarks(doc)]).toEqual([['f1', { removed: true }]]);
    expect(result.current.said).toBe(PdfWatermarkCopy.removed(1));
    expect(track).toHaveBeenCalledWith('Pdf', 'Removed', 'Watermark');
  });

  it('take another program’s out, or replace them', async () => {
    const { doc, ready } = readyOf(new Map(), 2);
    const { result } = opened(ready);
    await waitFor(() => expect(result.current.others).toBe(true));
    act(() => result.current.actions[INSERT_WATERMARK_UPDATE]!.run());
    const view = result.current.view;
    if (view.phase !== 'editing') throw new Error('not editing');
    expect(view.replacing).toBe(true);
    act(() => result.current.change({ ...view.form, text: 'OURS' }));
    act(() => result.current.write());
    expect([...PdfLiveChanges.watermarks(doc)]).toContainEqual([
      WATERMARK_OTHERS,
      { removed: true },
    ]);
    expect(result.current.said).toBe(PdfWatermarkCopy.replaced);
  });
});
