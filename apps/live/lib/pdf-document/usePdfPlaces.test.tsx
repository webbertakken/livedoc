// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageName, PdfChange, PdfLiveChanges, type PlacesRead } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { usePdfPlaces } from './usePdfPlaces';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
afterEach(() => vi.clearAllMocks());

// objects.md "Named places": the file's places and the live changes', listed for everyone at once.
const PAGES = [{ name: PageName.ofObject(3) }, { name: PageName.ofObject(4) }];
const READ: PlacesRead = {
  places: [
    { name: 'Later', page: PageName.ofObject(4), x: null, y: null },
    { name: 'Intro', page: PageName.ofObject(3), x: 1, y: 2 },
  ],
  cut: true,
  skipped: 0,
};

const settle = () => act(async () => {});

describe('usePdfPlaces', () => {
  it('reads while the file’s places are read, then lists them by page', async () => {
    const doc = PdfLiveChanges.load();
    const engine = { places: vi.fn(async () => READ) };
    const view = renderHook(() => usePdfPlaces(engine, 'drawer', doc, PAGES));
    expect(view.result.current).toEqual({ phase: 'reading', listed: [], cut: false });
    await settle();
    expect(view.result.current.phase).toBe('ready');
    expect(view.result.current.cut).toBe(true);
    expect(view.result.current.listed.map((place) => place.name)).toEqual(['Intro', 'Later']);
  });

  it('lists a place added, renamed or deleted by anyone at once', async () => {
    const doc = PdfLiveChanges.load();
    const engine = { places: async () => READ };
    const view = renderHook(() => usePdfPlaces(engine, 'drawer', doc, PAGES));
    await settle();
    act(() => {
      PdfChange.apply(
        doc,
        PdfChange.addPlace('n:new', { name: 'New', page: PAGES[1]!.name, at: null }),
      );
      PdfChange.apply(doc, PdfChange.renamePlace('f:Intro', 'Opening'));
      PdfChange.apply(doc, PdfChange.removePlace('f:Later'));
    });
    expect(view.result.current.listed.map((place) => [place.id, place.name])).toEqual([
      ['f:Intro', 'Opening'],
      ['n:new', 'New'],
    ]);
  });

  it('says the places could not be read, and logs it', async () => {
    const engine = { places: async () => Promise.reject(new Error('stopped')) };
    const doc = PdfLiveChanges.load();
    const view = renderHook(() => usePdfPlaces(engine, 'drawer', doc, PAGES));
    await settle();
    expect(view.result.current.phase).toBe('failed');
    expect(debugLog).toHaveBeenCalledWith('[pdf] places-failed', 'Error: stopped');
  });

  it('reads the places again for another drawer, a replaced stored file', async () => {
    const engine = { places: vi.fn(async () => READ) };
    const doc = PdfLiveChanges.load();
    const view = renderHook(({ by }) => usePdfPlaces(engine, by, doc, PAGES), {
      initialProps: { by: 'first' },
    });
    await settle();
    view.rerender({ by: 'second' });
    expect(view.result.current.phase).toBe('reading');
    await settle();
    expect(engine.places).toHaveBeenCalledTimes(2);
    expect(view.result.current.phase).toBe('ready');
  });
});
