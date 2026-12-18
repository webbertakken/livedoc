// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PageMatrix, PageObject, PageObjects } from '@livedoc/pdf-documents';
import { objectKey } from './usePdfObjectEdits';
import { pictureAt, usePdfPictureUnder } from './usePdfPictureUnder';

// objects.md "Save picture in the context menu": the topmost picture under where the pointer last moved or pressed on
// the pages, as the edits place, order, add and delete them; the pointer off the pages, on its way to the context menu, keeps it.

const SHAPE: PageObject = { name: 'o:0', kind: 'shape', bounds: [100, 100, 200, 200] };
const PICTURE: PageObject = { name: 'o:1', kind: 'picture', bounds: [150, 150, 250, 250] };
const ADDED: PageObject = { name: 'n:a', kind: 'picture', bounds: [0, 0, 50, 50] };
const READ = { objects: [SHAPE, PICTURE], count: 2 };
const NONE = {
  removed: new Set<string>(),
  added: new Map<number, readonly PageObject[]>(),
  orders: new Map<string, number>(),
  places: new Map(),
};

describe('pictureAt', () => {
  it('finds the topmost picture at a point, never a shape', () => {
    expect(pictureAt(NONE, 0, READ, { x: 175, y: 175 })).toEqual(PICTURE);
    expect(pictureAt(NONE, 0, READ, { x: 120, y: 120 })).toBeNull();
    expect(pictureAt(NONE, 0, READ, { x: 400, y: 400 })).toBeNull();
  });

  it('reckons with the edits: places, orders, the added and the deleted', () => {
    const moved = { ...NONE, places: new Map([[objectKey(0, 'o:1'), { moveX: 200 }]]) };
    expect(pictureAt(moved, 0, READ, { x: 400, y: 200 })).toEqual(PICTURE);
    const removed = { ...NONE, removed: new Set([objectKey(0, 'o:1')]) };
    expect(pictureAt(removed, 0, READ, { x: 175, y: 175 })).toBeNull();
    const added = {
      ...NONE,
      added: new Map([[0, [{ ...ADDED, bounds: [150, 150, 250, 250] as const }]]]),
    };
    expect(pictureAt(added, 0, READ, { x: 175, y: 175 })?.name).toBe('n:a');
    const sent = { ...added, orders: new Map([[objectKey(0, 'n:a'), -1]]) };
    expect(pictureAt(sent, 0, READ, { x: 175, y: 175 })?.name).toBe('o:1');
  });
});

// A letter page drawn upright at one view unit a point, shown 612 by 792 pixels at the window's top left.
const MATRIX: PageMatrix = [1, 0, 0, -1, 0, 792];

function setUp() {
  const pages = document.createElement('div');
  const sheet = document.createElement('div');
  sheet.dataset.pdfPage = '1';
  sheet.dataset.pdfPageTurns = '0';
  pages.append(sheet);
  document.body.append(pages);
  vi.spyOn(sheet, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: 612,
    height: 792,
  } as DOMRect);
  const engine = {
    pageObjects: vi.fn(async (): Promise<PageObjects> => ({ ...READ, cut: false })),
    pageMatrix: vi.fn(async () => MATRIX),
  };
  const view = renderHook(() =>
    usePdfPictureUnder({
      pagesElement: pages,
      engine,
      pages: [{ width: 612, height: 792 }],
      edits: NONE,
    }),
  );
  const move = (x: number, y: number) =>
    act(() => {
      sheet.dispatchEvent(
        new MouseEvent('pointermove', { bubbles: true, clientX: x, clientY: 792 - y }),
      );
    });
  return { pages, sheet, engine, view, move };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('usePdfPictureUnder', () => {
  it('reads a page once the pointer first passes over it, then knows the picture under it', async () => {
    const { engine, view, move } = setUp();
    move(175, 175);
    expect(view.result.current).toBeNull();
    await waitFor(() => expect(engine.pageMatrix).toHaveBeenCalledWith(0, 0));
    await act(async () => {});
    move(175, 175);
    expect(view.result.current).toEqual({ page: 0, object: PICTURE });
    move(120, 120);
    expect(view.result.current).toBeNull();
    expect(engine.pageObjects).toHaveBeenCalledTimes(1);
  });

  it('keeps the picture while the pointer is off the pages, until it moves on a page again', async () => {
    const { pages, view, move } = setUp();
    move(175, 175);
    await act(async () => {});
    move(175, 175);
    const under = view.result.current;
    expect(under).not.toBeNull();
    // On its way to the context menu: past the pages' edge, and over what is no page.
    act(() => {
      pages.dispatchEvent(new MouseEvent('pointerleave'));
      pages.dispatchEvent(
        new MouseEvent('pointermove', { bubbles: true, clientX: 700, clientY: 10 }),
      );
    });
    expect(view.result.current).toBe(under);
    move(20, 20);
    expect(view.result.current).toBeNull();
  });
});
