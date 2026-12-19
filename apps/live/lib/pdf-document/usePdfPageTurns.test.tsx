// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PageName, PdfCertifiedChanges, PdfLiveChanges } from '@livedoc/pdf-documents';
import { pdfUndo } from './pdf-undo';
import { usePdfPageTurns } from './usePdfPageTurns';

// docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and resizing"; signing.md "Changes after a
// signature".

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const NAMES = [3, 5, 8].map(PageName.ofObject);

function readyOf() {
  const doc = PdfLiveChanges.load();
  const ready = {
    binding: { doc },
    undo: pdfUndo(doc),
    storedFile: `blob-${Math.random()}`,
    storedTurns: new Map([[NAMES[2]!, 90]]),
    pages: NAMES.map((name) => ({ name })),
  } as never;
  return { doc, ready };
}

describe('usePdfPageTurns', () => {
  it('turns the page in view by each Rotate item, said politely', () => {
    const { doc, ready } = readyOf();
    const { result } = renderHook(() => usePdfPageTurns({ ready, editing: true, page: 2 }));
    act(() => result.current.actions['pages-rotate-clockwise']!.run());
    expect(PdfLiveChanges.pageTurns(doc).get(NAMES[2]!)).toBe(180);
    expect(result.current.said).toBe('Page 3 turned clockwise.');
    act(() => result.current.actions['pages-rotate-half-turn']!.run());
    expect(PdfLiveChanges.pageTurns(doc).get(NAMES[2]!)).toBe(0);
    expect(result.current.said).toBe('Page 3 turned a half turn.');
    act(() => result.current.actions['pages-rotate-counterclockwise']!.run());
    expect(PdfLiveChanges.pageTurns(doc).get(NAMES[2]!)).toBe(270);
  });

  it('offers nothing outside Editing', () => {
    const { ready } = readyOf();
    const { result } = renderHook(() => usePdfPageTurns({ ready, editing: false, page: 0 }));
    expect(result.current.actions).toEqual({});
  });

  it('asks Editing’s question first on a signed file; Edit anyway turns, Cancel does not', () => {
    const { doc, ready } = readyOf();
    PdfCertifiedChanges.hold(doc, null, 1);
    const { result } = renderHook(() => usePdfPageTurns({ ready, editing: true, page: 0 }));
    act(() => result.current.actions['pages-rotate-clockwise']!.run());
    expect(result.current.invalidating).not.toBeNull();
    act(() => result.current.cancel());
    expect(PdfLiveChanges.pageTurns(doc).size).toBe(0);
    act(() => result.current.actions['pages-rotate-clockwise']!.run());
    act(() => result.current.editAnyway());
    expect(PdfLiveChanges.pageTurns(doc).get(NAMES[0]!)).toBe(90);
    expect(result.current.said).toBe('Page 1 turned clockwise.');
  });

  it('turns the pages selected in the organise view, in place of the page in view', () => {
    const { doc, ready } = readyOf();
    const { result } = renderHook(() =>
      usePdfPageTurns({ ready, editing: true, page: 0, chosen: [NAMES[0]!, NAMES[1]!] }),
    );
    act(() => result.current.actions['pages-rotate-clockwise']!.run());
    expect([...PdfLiveChanges.pageTurns(doc)]).toEqual([
      [NAMES[0]!, 90],
      [NAMES[1]!, 90],
    ]);
    expect(result.current.said).toBe('2 pages turned clockwise.');
    act(() => result.current.turn([NAMES[2]!], 270));
    expect(PdfLiveChanges.pageTurns(doc).get(NAMES[2]!)).toBe(0);
  });
});
