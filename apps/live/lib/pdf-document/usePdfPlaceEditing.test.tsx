// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  NamedPlace,
  PageName,
  PDF_PLACE_NAME_MAX,
  PdfLiveChanges,
  type FilePlace,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { usePdfPlaceEditing, type PdfPlaceSpot, type PdfPlacesLive } from './usePdfPlaceEditing';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
afterEach(() => vi.clearAllMocks());

// objects.md "Named places": Add place, Rename, Delete; "Telemetry and observability"; "Errors".
const ONE = PageName.ofObject(3);
const FILE: FilePlace[] = [
  { name: 'Place 1', page: ONE, x: null, y: null },
  { name: 'Intro', page: ONE, x: 1, y: 2 },
];

function setUp(offered = true, spot: PdfPlaceSpot | null = { page: ONE, at: [10, 20] }) {
  const doc = PdfLiveChanges.load();
  const steps: string[] = [];
  const live: PdfPlacesLive = {
    binding: { doc },
    undo: {
      step: (place, act) => {
        steps.push(place.page);
        return act();
      },
    },
  };
  const listed = () => {
    const removed = new Set(
      [...PdfLiveChanges.removed(doc)].flatMap(([id, kind]) => (kind === 'place' ? [id] : [])),
    );
    return NamedPlace.list(FILE, PdfLiveChanges.placeEntries(doc), removed, [ONE]);
  };
  const spotInView = async () => spot;
  const view = renderHook(() => usePdfPlaceEditing(live, listed(), offered, spotInView));
  return { doc, steps, view, listed };
}

describe('usePdfPlaceEditing', () => {
  it('is handed only in Editing to a session that may change the document', () => {
    expect(setUp(false).view.result.current).toBeNull();
  });

  it('adds a place at the view’s top left, named for the lowest number no place has, one step', async () => {
    const { view, listed, steps } = setUp();
    let id: string | null = null;
    await act(async () => {
      id = await view.result.current!.add();
    });
    expect(listed().find((place) => place.id === id)).toMatchObject({
      name: 'Place 2',
      page: ONE,
      at: [10, 20],
    });
    expect(steps).toEqual([ONE]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Place');
    expect(debugLog).toHaveBeenCalledWith('[pdf] place-changed change=added');
  });

  it('adds nothing where no page is in view', async () => {
    const { view, listed } = setUp(true, null);
    await act(async () => {
      expect(await view.result.current!.add()).toBeNull();
    });
    expect(listed()).toHaveLength(2);
  });

  it('renames a place, trimmed, one step, counted', () => {
    const { view, listed } = setUp();
    act(() => {
      expect(view.result.current!.rename('f:Intro', '  Opening ')).toBeNull();
    });
    expect(listed().map((place) => place.name)).toContain('Opening');
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Place.Renamed');
    expect(debugLog).toHaveBeenCalledWith('[pdf] place-changed change=renamed');
  });

  it('refuses a name empty, too long or another place’s, saying why and logging it', () => {
    const { view, doc } = setUp();
    const rename = (typed: string) => view.result.current!.rename('f:Intro', typed);
    expect(rename(' ')).toBe('Give the place a name.');
    expect(rename('a'.repeat(PDF_PLACE_NAME_MAX + 1))).toBe(
      'Use a shorter name (127 characters at most).',
    );
    expect(rename('Place 1')).toBe('Another place has this name.');
    expect(debugLog).toHaveBeenCalledWith('[pdf] place-refused reason=empty');
    expect(debugLog).toHaveBeenCalledWith('[pdf] place-refused reason=long');
    expect(debugLog).toHaveBeenCalledWith('[pdf] place-refused reason=taken');
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
  });

  it('writes nothing for a name kept as it was', () => {
    const { view, doc } = setUp();
    expect(view.result.current!.rename('f:Intro', 'Intro')).toBeNull();
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
    expect(track).not.toHaveBeenCalled();
  });

  it('deletes a place at once, asking nothing, counted', () => {
    const { view, listed } = setUp();
    act(() => view.result.current!.remove('f:Intro'));
    expect(listed().map((place) => place.id)).toEqual(['f:Place 1']);
    expect(track).toHaveBeenCalledWith('Pdf', 'Deleted', 'Place');
    expect(debugLog).toHaveBeenCalledWith('[pdf] place-changed change=deleted');
  });
});
