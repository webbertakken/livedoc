// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PDF_ORGANISE_BOX_PX,
  PDF_ORGANISE_MAX_BOX_PX,
  PDF_ORGANISE_MIN_BOX_PX,
  PageName,
  type PageInfo,
} from '@livedoc/pdf-documents';
import { ORGANISE_PAGES } from './pdf-menus';
import { PdfOrganiseViewCopy, usePdfOrganiseView } from './usePdfOrganiseView';

// docs/specs/035-pdf-documents/organising-pages.md "The organise view", "Telemetry and observability", "Errors".

const { debugLog, track } = vi.hoisted(() => ({ debugLog: vi.fn(), track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));
vi.mock('@/lib/telemetry', () => ({ track }));

const NAMES = [3, 5, 8, 9].map(PageName.ofObject);
const PAGES = NAMES.map(
  (name, at) => ({ name, width: at === 1 ? 842 : 595, height: at === 1 ? 595 : 842 }) as PageInfo,
);

const organise = (
  props: { editing?: boolean; page?: number; pages?: readonly PageInfo[] } = {},
) => {
  const onOpenPage = vi.fn();
  const view = renderHook(
    ({ editing, page, pages }) => usePdfOrganiseView({ pages, editing, page, onOpenPage }),
    { initialProps: { editing: true, page: 2, pages: PAGES, ...props } },
  );
  return { ...view, onOpenPage };
};

beforeEach(() => {
  debugLog.mockClear();
  track.mockClear();
});

describe('usePdfOrganiseView', () => {
  it('opens by Organise pages, the page in view selected, and leaves by a second press', () => {
    const { result } = organise();
    expect(result.current.actions[ORGANISE_PAGES]!.checked).toBe(false);
    act(() => result.current.actions[ORGANISE_PAGES]!.run());
    expect(result.current.open).toBe(true);
    expect(result.current.actions[ORGANISE_PAGES]!.checked).toBe(true);
    expect(result.current.chosen).toEqual([NAMES[2]]);
    expect(debugLog).toHaveBeenCalledWith('[pdf] organise-view shown=true pages=4');
    expect(track).toHaveBeenCalledWith('Pdf', 'Opened', 'OrganiseView');
    act(() => result.current.actions[ORGANISE_PAGES]!.run());
    expect(result.current.open).toBe(false);
    expect(result.current.chosen).toEqual([]);
    expect(debugLog).toHaveBeenCalledWith('[pdf] organise-view shown=false pages=4');
  });

  it('offers nothing outside Editing, and leaves as Editing is left', () => {
    const { result, rerender } = organise();
    act(() => result.current.actions[ORGANISE_PAGES]!.run());
    rerender({ editing: false, page: 2, pages: PAGES });
    expect(result.current.open).toBe(false);
    expect(result.current.actions).toEqual({});
    expect(result.current.chosen).toEqual([]);
  });

  it('selects by press, ⇧, ⌘ and all, in the live order', () => {
    const { result } = organise();
    act(() => result.current.actions[ORGANISE_PAGES]!.run());
    act(() => result.current.press(NAMES[0]!, { extend: true }));
    expect(result.current.chosen).toEqual([NAMES[0], NAMES[1], NAMES[2]]);
    act(() => result.current.press(NAMES[1]!, { toggle: true }));
    expect(result.current.chosen).toEqual([NAMES[0], NAMES[2]]);
    act(() => result.current.selectAll());
    expect(result.current.chosen).toEqual(NAMES);
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages-chosen by=all count=4');
    act(() => result.current.press(NAMES[3]!, {}));
    expect(result.current.chosen).toEqual([NAMES[3]]);
  });

  it('keeps a selected page selected wherever it moves, and lets a deleted one go', () => {
    const { result, rerender } = organise();
    act(() => result.current.actions[ORGANISE_PAGES]!.run());
    act(() => result.current.selectBox([NAMES[0]!, NAMES[3]!], false));
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages-chosen by=box count=2');
    rerender({ editing: true, page: 0, pages: [PAGES[3]!, PAGES[1]!, PAGES[0]!] });
    expect(result.current.chosen).toEqual([NAMES[3], NAMES[0]]);
  });

  it('selects a typed range, and says what a range that is none says', () => {
    const { result } = organise();
    act(() => result.current.actions[ORGANISE_PAGES]!.run());
    let said: string | null = 'unset';
    act(() => void (said = result.current.selectRange('1, landscape')));
    expect(said).toBeNull();
    expect(result.current.chosen).toEqual([NAMES[0], NAMES[1]]);
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages-chosen by=range count=2');
    act(() => void (said = result.current.selectRange('40-50')));
    expect(said).toBe('There are no pages 40-50. This PDF has 4 pages.');
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages-range-refused reason=no-page');
    expect(result.current.chosen).toEqual([NAMES[0], NAMES[1]]);
    act(() => void (said = result.current.selectRange('some')));
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages-range-refused reason=not-a-range');
  });

  it('opens a page in the reading view as it leaves', () => {
    const { result, onOpenPage } = organise();
    act(() => result.current.actions[ORGANISE_PAGES]!.run());
    act(() => result.current.leave(3));
    expect(result.current.open).toBe(false);
    expect(onOpenPage).toHaveBeenCalledWith(3);
  });

  it('zooms the grid within its limits', () => {
    const { result } = organise();
    expect(result.current.boxPx).toBe(PDF_ORGANISE_BOX_PX);
    act(() => result.current.setBoxPx(10));
    expect(result.current.boxPx).toBe(PDF_ORGANISE_MIN_BOX_PX);
    act(() => result.current.setBoxPx(10_000));
    expect(result.current.boxPx).toBe(PDF_ORGANISE_MAX_BOX_PX);
  });

  it('says how many pages are selected', () => {
    expect(PdfOrganiseViewCopy.selected(3, 14)).toBe('3 of 14 pages selected');
    expect(PdfOrganiseViewCopy.selected(1, 1)).toBe('1 of 1 page selected');
    expect(PdfOrganiseViewCopy.selected(0, 14)).toBe('No pages selected');
  });
});
