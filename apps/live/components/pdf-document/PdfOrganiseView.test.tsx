// @vitest-environment jsdom
// docs/specs/035-pdf-documents/organising-pages.md "The organise view", "Keyboard and accessibility": the grid of
// thumbnails, its selection by press, ⇧, ⌘, box, ⌘A and the typed range, its keys, a drag of the selection, the
// toolbar acting on the selection, the zoom, and leaving.
import { act, createEvent, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { PageName, type PageBitmap, type PageInfo } from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { pdfMarksStore } from '@/lib/pdf-document/pdf-marks-store';
import { ORGANISE_PAGES, PAGES_DELETE, PAGES_INSERT_BLANK } from '@/lib/pdf-document/pdf-menus';
import type { PdfPageDrawer } from '@/lib/pdf-document/pdf-page-drawer';
import { resetPdfPresenceForTests } from '@/lib/pdf-document/pdf-presence-store';
import { usePdfOrganiseView } from '@/lib/pdf-document/usePdfOrganiseView';
import { PAGES_DRAG } from '@/lib/pdf-document/usePdfPageDrag';
import { PdfOrganiseView } from './PdfOrganiseView';
import type { PdfThumbnailActions } from './PdfThumbnails';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/pdf-document/pdf-paint', () => ({ paintPicture: vi.fn() }));

const page = (object: number, label: string | null = null, width = 595): PageInfo => ({
  name: PageName.ofObject(object),
  width,
  height: 842,
  rotation: 0,
  label,
});
// Page 3 lies turned: the same size as page 1, either way up.
const PAGES = [
  page(3, 'i'),
  page(5, 'ii'),
  { ...page(7), width: 842, height: 595 },
  page(9, null, 1191),
];
const NAMES = PAGES.map(({ name }) => name);

const bitmap: PageBitmap = {
  width: 2,
  height: 2,
  rgba: new Uint8ClampedArray(16),
  toView: [1, 0, 0, -1, 0, 842],
};

class AllInView {
  private readonly report: (entries: IntersectionObserverEntry[]) => void;
  constructor(report: (entries: IntersectionObserverEntry[]) => void) {
    this.report = report;
  }
  observe(target: Element) {
    this.report([{ target, isIntersecting: true } as unknown as IntersectionObserverEntry]);
  }
  unobserve() {}
  disconnect() {}
}

// The grid is wide enough for two columns of the first box: two cells of 184 and a gap of 16.
class TwoColumns {
  private readonly report: (entries: ResizeObserverEntry[]) => void;
  constructor(report: (entries: ResizeObserverEntry[]) => void) {
    this.report = report;
  }
  observe() {
    this.report([{ contentRect: { width: 400 } } as unknown as ResizeObserverEntry]);
  }
  disconnect() {}
}

const drawer = (): PdfPageDrawer => ({
  draw: async () => null,
  forget: () => {},
  drawTile: async () => null,
  forgetTile: () => {},
  drawThumbnail: async () => bitmap,
  forgetThumbnail: () => {},
  givePixels: () => {},
  firstDrawn: () => new Promise<void>(() => {}),
});

function Harness({
  actions,
  pageActions,
  onOpenPage,
}: {
  actions: OfficeActions;
  pageActions: PdfThumbnailActions;
  onOpenPage: (index: number) => void;
}) {
  const organise = usePdfOrganiseView({ pages: PAGES, editing: true, page: 1, onOpenPage });
  return (
    <>
      <button type="button" onClick={() => organise.actions[ORGANISE_PAGES]?.run()}>
        Toggle
      </button>
      <output data-testid="chosen">{organise.chosen.join(' ')}</output>
      {organise.open ? (
        <PdfOrganiseView
          tabId="t1"
          pages={PAGES}
          drawer={drawer()}
          marks={pdfMarksStore(new Y.Doc())}
          organise={organise}
          actions={actions}
          pageActions={pageActions}
        />
      ) : null}
    </>
  );
}

function show(extra: Partial<PdfThumbnailActions> = {}) {
  const actions = {
    [PAGES_DELETE]: { run: vi.fn() },
    [PAGES_INSERT_BLANK]: { run: vi.fn() },
  };
  const pageActions = {
    onMove: vi.fn(),
    onDuplicate: vi.fn(),
    onDelete: vi.fn(),
    onHold: vi.fn(),
    onPaste: vi.fn(),
    ...extra,
  };
  const onOpenPage = vi.fn();
  render(<Harness actions={actions} pageActions={pageActions} onOpenPage={onOpenPage} />);
  fireEvent.click(screen.getByRole('button', { name: 'Toggle' }));
  return { actions, pageActions, onOpenPage };
}

const chosen = () => screen.getByTestId('chosen').textContent?.split(' ').filter(Boolean) ?? [];
const cells = () => screen.getAllByRole('gridcell');
const grid = () => screen.getByRole('grid', { name: 'Pages' });

beforeEach(() => {
  resetPdfPresenceForTests();
  vi.stubGlobal('IntersectionObserver', AllInView);
  vi.stubGlobal('ResizeObserver', TwoColumns);
});
afterEach(() => vi.unstubAllGlobals());

describe('the organise view', () => {
  it('is a grid of rows, many selectable, each cell named as its thumbnail, the page in view selected', () => {
    show();
    expect(screen.getByRole('region', { name: 'Organise pages' })).toBeTruthy();
    expect(grid().getAttribute('aria-multiselectable')).toBe('true');
    expect(
      screen.getAllByRole('row').map((row) => within(row).getAllByRole('gridcell').length),
    ).toEqual([2, 2]);
    expect(cells().map((cell) => cell.getAttribute('aria-label'))).toEqual([
      'Page 1, i',
      'Page 2, ii',
      'Page 3',
      'Page 4',
    ]);
    expect(cells().map((cell) => cell.getAttribute('aria-selected'))).toEqual([
      'false',
      'true',
      'false',
      'false',
    ]);
    expect(document.activeElement).toBe(cells()[1]);
    expect(cells().filter((cell) => cell.tabIndex === 0)).toEqual([cells()[1]]);
  });

  it('adds a page’s size where it differs from the first page’s', () => {
    show();
    expect(cells()[3]!.textContent).toContain('420 × 297 mm');
    expect(cells()[0]!.textContent).not.toContain('mm');
    expect(cells()[2]!.textContent).not.toContain('mm');
  });

  it('selects by press, ⇧ a run and ⌘ one more or one less', () => {
    show();
    fireEvent.click(cells()[0]!);
    expect(chosen()).toEqual([NAMES[0]]);
    fireEvent.click(cells()[2]!, { shiftKey: true });
    expect(chosen()).toEqual(NAMES.slice(0, 3));
    fireEvent.click(cells()[1]!, { metaKey: true });
    expect(chosen()).toEqual([NAMES[0], NAMES[2]]);
  });

  it('moves by arrow keys, a row by ↑ and ↓; Space selects, ⇧ extends, ⌘A all', () => {
    show();
    fireEvent.keyDown(grid(), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(cells()[3]);
    fireEvent.keyDown(grid(), { key: ' ' });
    expect(chosen()).toEqual([NAMES[1], NAMES[3]]);
    fireEvent.keyDown(grid(), { key: 'ArrowLeft', shiftKey: true });
    expect(chosen()).toEqual([NAMES[2], NAMES[3]]);
    fireEvent.keyDown(grid(), { key: 'Home' });
    expect(document.activeElement).toBe(cells()[0]);
    fireEvent.keyDown(grid(), { key: 'a', metaKey: true });
    expect(chosen()).toEqual(NAMES);
  });

  it('deletes, holds and pastes by keys, on the selection and the page focused', () => {
    const { pageActions } = show();
    fireEvent.keyDown(grid(), { key: 'a', ctrlKey: true });
    fireEvent.keyDown(grid(), { key: 'c', metaKey: true });
    expect(pageActions.onHold).toHaveBeenCalledWith('copy', NAMES);
    fireEvent.keyDown(grid(), { key: 'v', metaKey: true });
    expect(pageActions.onPaste).toHaveBeenCalledWith(NAMES[1]);
    fireEvent.keyDown(grid(), { key: 'Delete' });
    expect(pageActions.onDelete).toHaveBeenCalledWith(NAMES);
  });

  it('opens a page by Enter or a double press, and leaves by Escape and Done', () => {
    const { onOpenPage } = show();
    fireEvent.keyDown(grid(), { key: 'Enter' });
    expect(onOpenPage).toHaveBeenCalledWith(1);
    expect(screen.queryByRole('grid')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Toggle' }));
    fireEvent.doubleClick(cells()[3]!);
    expect(onOpenPage).toHaveBeenCalledWith(3);
    fireEvent.click(screen.getByRole('button', { name: 'Toggle' }));
    fireEvent.keyDown(grid(), { key: 'Escape' });
    expect(screen.queryByRole('grid')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Toggle' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('grid')).toBeNull();
    expect(onOpenPage).toHaveBeenCalledTimes(2);
  });

  it('drags the selection to a gap, and copies it with ⌥', () => {
    const { pageActions } = show();
    fireEvent.click(cells()[1]!);
    fireEvent.click(cells()[2]!, { metaKey: true });
    const data = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };
    // jsdom's drag events carry no point and no keys: they are put on each by hand. It lays nothing out either: every
    // cell's box is at 0, so a point right of 0 is past its middle.
    const drag = (
      kind: 'dragOver' | 'drop',
      cell: HTMLElement,
      keys: { clientX?: number; altKey?: boolean },
    ) => {
      const event = createEvent[kind](cell, { dataTransfer: data });
      for (const [key, value] of Object.entries(keys)) Object.defineProperty(event, key, { value });
      fireEvent(cell, event);
    };
    fireEvent.dragStart(cells()[2]!, { dataTransfer: data });
    drag('dragOver', cells()[3]!, { clientX: 10 });
    drag('drop', cells()[3]!, {});
    expect(pageActions.onMove).toHaveBeenCalledWith([NAMES[1], NAMES[2]], 4);
    fireEvent.dragStart(cells()[0]!, { dataTransfer: data });
    expect(chosen()).toEqual([NAMES[0]]);
    drag('dragOver', cells()[1]!, { clientX: -10 });
    drag('drop', cells()[1]!, { altKey: true });
    expect(pageActions.onDuplicate).toHaveBeenCalledWith([NAMES[0]], 1);
  });

  it('carries a drag to another PDF document, and takes one from another as a paste', () => {
    const held = {
      id: 'drag',
      op: 'cut' as const,
      from: {
        ownerId: 'ada',
        documentId: 'contract',
        tabId: 'pdf',
        shareCode: null,
        name: 'Contract',
      },
      pages: [NAMES[0]!],
      copyOut: true,
    };
    const onCarry = vi.fn(() => held);
    const onDropPages = vi.fn();
    show({ onCarry, onDropPages });
    const out = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };
    fireEvent.dragStart(cells()[0]!, { dataTransfer: out });
    expect(onCarry).toHaveBeenCalledWith([NAMES[0]]);
    expect(out.setData).toHaveBeenCalledWith(PAGES_DRAG, JSON.stringify(held));
    fireEvent.dragEnd(cells()[0]!, { dataTransfer: out });
    // A drag from another document carries its pages; the line shows where they land.
    const theirs = {
      types: [PAGES_DRAG],
      getData: (type: string) => (type === PAGES_DRAG ? JSON.stringify(held) : ''),
      dropEffect: '',
    };
    const over = createEvent.dragOver(cells()[2]!, { dataTransfer: theirs });
    Object.defineProperty(over, 'clientX', { value: 10 });
    fireEvent(cells()[2]!, over);
    expect(document.querySelector('[data-pdf-organise-gap]')).not.toBeNull();
    const drop = createEvent.drop(cells()[2]!, { dataTransfer: theirs });
    Object.defineProperty(drop, 'altKey', { value: true });
    fireEvent(cells()[2]!, drop);
    expect(onDropPages).toHaveBeenCalledWith(held, 3, true);
    // One that leaves the grid takes its line with it.
    fireEvent(cells()[0]!, over);
    fireEvent.dragLeave(screen.getByRole('grid'), { relatedTarget: document.body });
    expect(document.querySelector('[data-pdf-organise-gap]')).toBeNull();
    // A drag that carries no pages is not taken.
    const files = createEvent.dragOver(cells()[1]!, { dataTransfer: { types: ['Files'] } });
    fireEvent(cells()[1]!, files);
    expect(document.querySelector('[data-pdf-organise-gap]')).toBeNull();
  });

  it('selects the pages a box from empty space touches', () => {
    show();
    for (const [at, cell] of cells().entries())
      vi.spyOn(cell, 'getBoundingClientRect').mockReturnValue({
        left: (at % 2) * 200,
        right: (at % 2) * 200 + 180,
        top: Math.floor(at / 2) * 250,
        bottom: Math.floor(at / 2) * 250 + 230,
      } as DOMRect);
    const scroller = grid().parentElement!;
    fireEvent.pointerDown(scroller, { button: 0, clientX: 190, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(scroller, { clientX: 260, clientY: 300, pointerId: 1 });
    fireEvent.pointerUp(scroller, { clientX: 260, clientY: 300, pointerId: 1 });
    expect(chosen()).toEqual([NAMES[1], NAMES[3]]);
  });

  it('says how many pages are selected, and selects a typed range or says why it cannot', () => {
    show();
    expect(screen.getByText('1 of 4 pages selected')).toBeTruthy();
    const field = screen.getByRole('textbox', { name: 'Select pages' });
    fireEvent.change(field, { target: { value: 'odd' } });
    fireEvent.submit(field);
    expect(chosen()).toEqual([NAMES[0], NAMES[2]]);
    expect(screen.getByText('2 of 4 pages selected')).toBeTruthy();
    fireEvent.change(field, { target: { value: '9' } });
    fireEvent.submit(field);
    expect(screen.getByRole('alert').textContent).toBe('There is no page 9. This PDF has 4 pages.');
    expect(field.getAttribute('aria-invalid')).toBe('true');
  });

  it('runs the Pages menu’s actions from its toolbar, dimmed but Insert while nothing is selected', () => {
    const { actions } = show();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(actions[PAGES_DELETE].run).toHaveBeenCalled();
    fireEvent.click(cells()[1]!, { metaKey: true });
    expect(screen.getByText('No pages selected')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Delete' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'More' }).disabled).toBe(true);
    // Not built here: an operation whose action the menu has not bound is dimmed too.
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Duplicate' }).disabled).toBe(
      true,
    );
    // Insert stays offered with nothing selected: its menu holds Blank page.
    fireEvent.click(screen.getByRole('button', { name: 'Insert' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Blank page' }));
    expect(actions[PAGES_INSERT_BLANK].run).toHaveBeenCalled();
  });

  it('zooms the grid by its slider', () => {
    show();
    const slider = screen.getByRole('slider', { name: 'Thumbnail size' });
    act(() => void fireEvent.change(slider, { target: { value: '320' } }));
    expect((slider as HTMLInputElement).value).toBe('320');
    expect(grid().style.gridTemplateColumns).toBe('repeat(1, 344px)');
  });
});
