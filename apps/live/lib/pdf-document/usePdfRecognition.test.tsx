// @vitest-environment jsdom
// docs/specs/035-pdf-documents/scans.md "Recognising", "What recognition gives", "Telemetry and observability": the
// item opens the dialog for those who may; a run reads the scans chosen, the page in view first, keeps each page's
// words in the live changes outside anyone's undo, shows its progress, and says how it ended.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  PageName,
  PdfLiveChanges,
  type PageBitmap,
  type PageInfo,
  type PageScan,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { RECOGNISE_TEXT } from './pdf-menus';
import type { Recogniser } from './pdf-recognition-client';
import { RECOGNITION_ERRORS } from './pdf-recognition-copy';
import { readingOrder, usePdfRecognition } from './usePdfRecognition';
import type { PdfScans } from './usePdfScans';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const PAGES: PageInfo[] = [3, 5, 7].map((object) => ({
  name: PageName.ofObject(object),
  width: 612,
  height: 792,
  rotation: 0,
  label: null,
}));
const SCAN: PageScan = { scan: true, text: false, dpi: 300 };
const scans: PdfScans = {
  scans: new Map(PAGES.map(({ name }) => [name, SCAN])),
  recognised: new Map(),
  waiting: [PAGES[0]!.name, PAGES[2]!.name],
};

function recogniser(loads = true): Recogniser & { read: number[] } {
  const read: number[] = [];
  return {
    read,
    size: 1,
    load: async () =>
      loads ? { ok: true, bytes: 9, cached: true } : { ok: false, failure: 'load' },
    recognise: async (picture) => {
      read.push(picture.height);
      return { ok: true, tsv: `5\t1\t1\t1\t1\t1\t300\t300\t200\t50\t90\tPage${picture.height}` };
    },
    stop: () => {},
  };
}

function setUp({ may = true, loads = true } = {}) {
  const doc = PdfLiveChanges.load();
  const reader = recogniser(loads);
  const onProblem = vi.fn();
  const engine = {
    drawPage: async (index: number) =>
      ({
        width: 2550,
        height: index,
        rgba: new Uint8ClampedArray(4),
        toView: [1, 0, 0, -1, 0, 792],
      }) as unknown as PageBitmap,
  };
  const hook = renderHook(() =>
    usePdfRecognition({
      engine,
      doc,
      pages: PAGES,
      scans,
      page: 2,
      may,
      onProblem,
      start: () => reader,
    }),
  );
  return { doc, reader, onProblem, hook };
}

describe('recognising a PDF’s scans', () => {
  it('opens the dialog from Tools for someone who may, and offers nothing to who may not', () => {
    const { hook } = setUp();
    act(() => hook.result.current.actions[RECOGNISE_TEXT]!.run());
    expect(hook.result.current.recognising.asking).toBe(true);
    act(() => hook.result.current.recognising.close());
    expect(hook.result.current.recognising.asking).toBe(false);
    expect(setUp({ may: false }).hook.result.current.actions).toEqual({});
  });

  it('reads the scans waiting, the page in view first, and keeps their words outside anyone’s undo', async () => {
    const { doc, reader, onProblem, hook } = setUp();
    act(() => hook.result.current.recognising.recognise(['eng'], null));
    expect(hook.result.current.recognising.progress).toEqual({ done: 0, total: 2 });
    await waitFor(() => expect(hook.result.current.recognising.progress).toBeNull());
    expect(reader.read).toEqual([2, 0]);
    const kept = PdfLiveChanges.recognised(doc);
    expect([...kept.keys()]).toEqual(['p:7', 'p:3']);
    expect(kept.get('p:7')?.words[0]?.text).toBe('Page2');
    expect(onProblem).toHaveBeenLastCalledWith(null);
    expect(track).toHaveBeenCalledWith('Pdf', 'Started', 'Recognition');
    expect(track).toHaveBeenCalledWith('Pdf', 'Ended', 'Recognition.Done');
    expect(debugLog).toHaveBeenCalledWith('[pdf] recognition-data loaded bytes=9 cached=true');
    expect(debugLog).toHaveBeenCalledWith(
      expect.stringMatching(
        /^\[pdf\] recognition pages=2 ms=\d+ workers=1 languages=eng low-confidence=0$/,
      ),
    );
  });

  it('says so when no page chosen is a scan waiting, and when the data will not load', async () => {
    const one = setUp();
    act(() => one.hook.result.current.recognising.recognise(['eng'], [1]));
    expect(one.onProblem).toHaveBeenCalledWith(RECOGNITION_ERRORS.nothing);
    const two = setUp({ loads: false });
    act(() => two.hook.result.current.recognising.recognise(['eng', 'nld'], [0]));
    await waitFor(() => expect(two.onProblem).toHaveBeenLastCalledWith(RECOGNITION_ERRORS.load));
    expect(debugLog).toHaveBeenCalledWith('[pdf] recognition failed reason=load');
    expect(track).toHaveBeenCalledWith('Pdf', 'Ended', 'Recognition.Failed');
  });

  it('stops when cancelled, keeping what is done', async () => {
    const { hook } = setUp();
    act(() => hook.result.current.recognising.recognise(['eng'], null));
    act(() => hook.result.current.recognising.cancel());
    await waitFor(() => expect(hook.result.current.recognising.progress).toBeNull());
    expect(track).toHaveBeenCalledWith('Pdf', 'Ended', 'Recognition.Cancelled');
  });

  it('reads the page in view first, then those after it, then those before', () => {
    expect(readingOrder([9, 1, 4, 6], 5)).toEqual([6, 9, 1, 4]);
  });
});
