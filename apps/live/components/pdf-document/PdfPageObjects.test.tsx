// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ObjectPlace, PageMatrix, PageObject } from '@livedoc/pdf-documents';
import { PdfObjectSelection } from '@/lib/pdf-document/pdf-object-selection';
import type { PdfPageDrawer } from '@/lib/pdf-document/pdf-page-drawer';
import { PdfTextBoxTool } from '@/lib/pdf-document/pdf-text-box-tool';
import { objectKey, type PdfObjectEdits } from '@/lib/pdf-document/usePdfObjectEdits';
import { NO_DESCRIPTION_HINT, PdfPageObjects } from './PdfPageObjects';

// objects.md "Selecting", "Placing", "Keyboard and accessibility": with the Object tool in hand each picture and shape
// is a button; a press selects the topmost and shows its handles; a drag moves it, a handle sizes it, the rotate handle
// turns it, each written once let go; Escape puts it back; keys move, resize and delete the selected one. In cropping
// ("Pictures": Crop) its handles and arrows cut its sides.

// A letter page drawn upright at one view unit a point, the window's pixels the view's.
const MATRIX: PageMatrix = [1, 0, 0, -1, 0, 792];
const SHAPE: PageObject = { name: 'o:0', kind: 'shape', bounds: [72, 600, 172, 650] };
// Over the shape's right half, drawn after it.
const PICTURE: PageObject = { name: 'o:1', kind: 'picture', bounds: [120, 600, 240, 680] };
const DRAWER = {} as PdfPageDrawer;

function setUp(
  places: ReadonlyMap<string, ObjectPlace> = new Map(),
  {
    alts = new Map(),
    added = new Map(),
    orders = new Map(),
    snap = 0,
  }: Pick<Partial<PdfObjectEdits>, 'alts' | 'added' | 'orders'> & { snap?: number } = {},
) {
  const place = vi.fn<
    (page: number, object: PageObject, place: ObjectPlace, change: string) => boolean
  >(() => true);
  const remove = vi.fn<PdfObjectEdits['remove']>();
  const edits: PdfObjectEdits = {
    drawings: new Map(),
    places,
    removed: new Set(),
    alts,
    added,
    pictures: new Map(),
    restyles: new Map(),
    orders,
    tool: PdfTextBoxTool.create(),
    selection: PdfObjectSelection.create(),
    cropping: PdfTextBoxTool.create(),
    place,
    remove,
    // Each object written as one, so a test reads several as it reads one.
    placeEach: vi.fn<PdfObjectEdits['placeEach']>((page, placed, change) => {
      for (const each of placed) place(page, each.object, each.place, change);
      return true;
    }),
    removeEach: vi.fn<PdfObjectEdits['removeEach']>((page, objects) => {
      for (const object of objects) remove(page, object);
    }),
    add: vi.fn(() => null),
    addShape: vi.fn(() => null),
    describe: vi.fn(() => true),
    replace: vi.fn(() => true),
    restyle: vi.fn(() => true),
    orderEach: vi.fn(() => true),
    addCopies: vi.fn(() => null),
  };
  const engine = {
    pageObjects: vi.fn(async () => ({ objects: [SHAPE, PICTURE], cut: false, count: 3 })),
  };
  const view = render(
    <PdfPageObjects
      engine={engine}
      edits={edits}
      index={0}
      matrix={MATRIX}
      width={612}
      height={792}
      gap={24}
      reach={6}
      snap={snap}
      drawnBy={DRAWER}
    />,
  );
  const layer = view.container.querySelector('[data-pdf-objects]')!;
  return { edits, engine, view, layer };
}

/** A press at a place of the page, dragged to another and let go; y up the page. */
function drag(target: Element, [x0, y0]: number[], [x1, y1]: number[], shiftKey = false) {
  fireEvent.pointerDown(target, {
    button: 0,
    clientX: x0,
    clientY: 792 - y0!,
    pointerId: 1,
    shiftKey,
  });
  fireEvent.pointerMove(target, { clientX: x1, clientY: 792 - y1!, pointerId: 1, shiftKey });
  fireEvent.pointerUp(target, { clientX: x1, clientY: 792 - y1!, pointerId: 1 });
}

/** A press at a place of the page let go where it was; ⇧ held or not. */
function press(target: Element, [x, y]: number[], shiftKey = false) {
  fireEvent.pointerDown(target, {
    button: 0,
    clientX: x,
    clientY: 792 - y!,
    pointerId: 1,
    shiftKey,
  });
  fireEvent.pointerUp(target, { clientX: x, clientY: 792 - y!, pointerId: 1 });
}

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: 612,
    height: 792,
  } as DOMRect);
});

afterEach(() => vi.restoreAllMocks());

describe('a page’s pictures and shapes with the Object tool', () => {
  it('names each as a button, in the order the page draws them', async () => {
    setUp();
    const buttons = await screen.findAllByRole('button');
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Shape, page 1',
      'Picture, no description, page 1',
    ]);
  });

  // objects.md "Keyboard and accessibility": a picture announced with its description, or the action that adds one.
  it('names a picture by its description, a picture added after the file’s own', async () => {
    setUp(new Map(), {
      alts: new Map([[objectKey(0, 'o:1'), 'A blue square']]),
      added: new Map([[0, [{ name: 'n:new', kind: 'picture', bounds: [10, 10, 50, 50] }]]]),
    });
    await waitFor(() => expect(screen.getAllByRole('button')).toHaveLength(3));
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Shape, page 1',
      'Picture: A blue square, page 1',
      'Picture, no description, page 1',
    ]);
    expect(buttons[2]!.getAttribute('aria-description')).toBe(NO_DESCRIPTION_HINT);
    expect(buttons[1]!.hasAttribute('aria-description')).toBe(false);
  });

  it('selects the topmost under a press, focused, with its handles; ⌥ the one beneath', async () => {
    const { edits, layer } = setUp();
    await screen.findAllByRole('button');
    fireEvent.pointerDown(layer, { button: 0, clientX: 150, clientY: 792 - 620, pointerId: 1 });
    fireEvent.pointerUp(layer, { clientX: 150, clientY: 792 - 620, pointerId: 1 });
    expect(edits.selection.get()?.object).toEqual(PICTURE);
    expect(document.activeElement?.getAttribute('data-pdf-object')).toBe('o:1');
    expect(layer.querySelectorAll('[data-pdf-object-handle]')).toHaveLength(9);
    // A press that never became a drag changed nothing.
    expect(edits.place).not.toHaveBeenCalled();
    fireEvent.pointerDown(layer, {
      button: 0,
      altKey: true,
      clientX: 150,
      clientY: 792 - 620,
      pointerId: 1,
    });
    fireEvent.pointerUp(layer, { clientX: 150, clientY: 792 - 620, pointerId: 1 });
    expect(edits.selection.get()?.object).toEqual(SHAPE);
    // A press on nothing lets it go.
    fireEvent.pointerDown(layer, { button: 0, clientX: 500, clientY: 100, pointerId: 1 });
    expect(edits.selection.get()).toBeNull();
  });

  // objects.md "Arranging": A rank. The page draws its objects from the lowest rank up; a press takes the topmost.
  it('lists and selects the objects in the order their ranks draw them', async () => {
    const { edits, layer } = setUp(new Map(), { orders: new Map([[objectKey(0, 'o:0'), 1.5]]) });
    const buttons = await screen.findAllByRole('button');
    expect(buttons.map((button) => button.getAttribute('data-pdf-object'))).toEqual(['o:1', 'o:0']);
    fireEvent.pointerDown(layer, { button: 0, clientX: 150, clientY: 792 - 620, pointerId: 1 });
    fireEvent.pointerUp(layer, { clientX: 150, clientY: 792 - 620, pointerId: 1 });
    expect(edits.selection.get()?.object).toEqual(SHAPE);
  });

  // objects.md "Selecting": Several selected, With several selected.
  it('adds with ⇧ and takes out again; several show no handles and move as one step', async () => {
    const { edits, layer } = setUp();
    await screen.findAllByRole('button');
    press(layer, [90, 610]);
    press(layer, [200, 670], true);
    expect(edits.selection.get()).toEqual({ page: 0, object: SHAPE, objects: [SHAPE, PICTURE] });
    expect(layer.querySelectorAll('[data-pdf-object-handle]')).toHaveLength(0);
    expect(layer.querySelectorAll('[aria-pressed="true"]')).toHaveLength(2);
    drag(layer, [90, 610], [100, 600]);
    expect(edits.placeEach).toHaveBeenCalledTimes(1);
    expect(edits.placeEach).toHaveBeenCalledWith(
      0,
      [
        { object: SHAPE, place: { moveX: 10, moveY: -10 } },
        { object: PICTURE, place: { moveX: 10, moveY: -10 } },
      ],
      'moved',
    );
    press(layer, [200, 670], true);
    expect(edits.selection.get()).toEqual({ page: 0, object: SHAPE });
  });

  it('selects one of several alone by a press that never becomes a drag', async () => {
    const { edits, layer } = setUp();
    await screen.findAllByRole('button');
    act(() => edits.selection.set({ page: 0, object: SHAPE, objects: [SHAPE, PICTURE] }));
    press(layer, [200, 670]);
    expect(edits.selection.get()).toEqual({ page: 0, object: PICTURE });
  });

  it('selects every object a rectangle from where none is touches, ⇧ adding', async () => {
    const { edits, layer } = setUp();
    await screen.findAllByRole('button');
    fireEvent.pointerDown(layer, { button: 0, clientX: 300, clientY: 792 - 700, pointerId: 1 });
    fireEvent.pointerMove(layer, { clientX: 200, clientY: 792 - 660, pointerId: 1 });
    expect(layer.querySelector('[data-pdf-objects-rectangle]')).not.toBeNull();
    fireEvent.pointerUp(layer, { clientX: 200, clientY: 792 - 660, pointerId: 1 });
    expect(layer.querySelector('[data-pdf-objects-rectangle]')).toBeNull();
    expect(edits.selection.get()).toEqual({ page: 0, object: PICTURE });
    drag(layer, [50, 560], [80, 605], true);
    expect(edits.selection.get()).toEqual({ page: 0, object: PICTURE, objects: [PICTURE, SHAPE] });
    // Without ⇧, a rectangle that touches nothing lets everything go.
    drag(layer, [400, 100], [450, 150]);
    expect(edits.selection.get()).toBeNull();
  });

  it('moves and deletes every object selected by the keys, as one step', async () => {
    const { edits } = setUp();
    const [shape] = await screen.findAllByRole('button');
    act(() => edits.selection.set({ page: 0, object: SHAPE, objects: [SHAPE, PICTURE] }));
    fireEvent.keyDown(shape!, { key: 'ArrowDown' });
    expect(edits.placeEach).toHaveBeenLastCalledWith(
      0,
      [
        { object: SHAPE, place: { moveY: -1 } },
        { object: PICTURE, place: { moveY: -1 } },
      ],
      'moved',
    );
    fireEvent.keyDown(shape!, { key: 'Delete' });
    expect(edits.removeEach).toHaveBeenCalledWith(0, [SHAPE, PICTURE]);
  });

  it('moves the object dragged, written once let go', async () => {
    const { edits, layer } = setUp();
    await screen.findAllByRole('button');
    drag(layer, [100, 610], [120, 600]);
    expect(edits.place).toHaveBeenCalledWith(0, SHAPE, { moveX: 20, moveY: -10 }, 'moved');
  });

  // objects.md "Arranging": Smart guides.
  it('snaps a move to the guides it nears, showing them while it lasts; ⌘ or Ctrl held, it never snaps', async () => {
    const { edits, layer } = setUp(undefined, { snap: 6 });
    await screen.findAllByRole('button');
    // The shape's left side, moved 46 across, stands at 118, 2 short of the picture's at 120: it snaps 2 further.
    fireEvent.pointerDown(layer, { button: 0, clientX: 100, clientY: 792 - 610, pointerId: 1 });
    fireEvent.pointerMove(layer, { clientX: 146, clientY: 792 - 700, pointerId: 1 });
    expect(layer.querySelector('[data-pdf-object-guide="x"]')).not.toBeNull();
    fireEvent.pointerUp(layer, { clientX: 146, clientY: 792 - 700, pointerId: 1 });
    expect(edits.place).toHaveBeenLastCalledWith(0, SHAPE, { moveX: 48, moveY: 90 }, 'moved');
    expect(layer.querySelector('[data-pdf-object-guide]')).toBeNull();

    fireEvent.pointerDown(layer, { button: 0, clientX: 100, clientY: 792 - 610, pointerId: 1 });
    fireEvent.pointerMove(layer, {
      ...{ clientX: 146, clientY: 792 - 700, pointerId: 1 },
      ctrlKey: true,
    });
    expect(layer.querySelector('[data-pdf-object-guide]')).toBeNull();
    fireEvent.pointerUp(layer, { clientX: 146, clientY: 792 - 700, pointerId: 1, ctrlKey: true });
    expect(edits.place).toHaveBeenLastCalledWith(0, SHAPE, { moveX: 46, moveY: 90 }, 'moved');
  });

  it('sizes by a handle and turns by the rotate handle', async () => {
    const { edits, layer } = setUp();
    await screen.findAllByRole('button');
    act(() => edits.selection.set({ page: 0, object: PICTURE }));
    const right = layer.querySelector('[data-pdf-object-handle="1,0"]')!;
    drag(right, [240, 640], [300, 640]);
    expect(edits.place).toHaveBeenLastCalledWith(0, PICTURE, { scaleX: 1.5, moveX: 30 }, 'resized');
    const knob = layer.querySelector('[data-pdf-object-handle="rotate"]')!;
    drag(knob, [180, 704], [80, 641]);
    expect(edits.place).toHaveBeenLastCalledWith(0, PICTURE, { turn: 90 }, 'rotated');
  });

  it('puts the object back on Escape while a drag lasts', async () => {
    const { edits, layer } = setUp();
    await screen.findAllByRole('button');
    fireEvent.pointerDown(layer, { button: 0, clientX: 100, clientY: 792 - 610, pointerId: 1 });
    fireEvent.pointerMove(layer, { clientX: 140, clientY: 792 - 610, pointerId: 1 });
    expect(layer.querySelector('[data-pdf-object="o:0"]')!.getAttribute('points')).toContain(
      '112,',
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.pointerUp(layer, { clientX: 140, clientY: 792 - 610, pointerId: 1 });
    expect(edits.place).not.toHaveBeenCalled();
    expect(layer.querySelector('[data-pdf-object="o:0"]')!.getAttribute('points')).toContain('72,');
  });

  it('moves, resizes and deletes the focused object by keys, from its place now', async () => {
    const { edits } = setUp(new Map([[objectKey(0, 'o:0'), { moveX: 5 }]]));
    const [shape] = await screen.findAllByRole('button');
    fireEvent.keyDown(shape!, { key: 'ArrowRight', shiftKey: true });
    expect(edits.place).toHaveBeenLastCalledWith(0, SHAPE, { moveX: 15 }, 'moved');
    fireEvent.keyDown(shape!, { key: 'ArrowUp' });
    expect(edits.place).toHaveBeenLastCalledWith(0, SHAPE, { moveX: 5, moveY: 1 }, 'moved');
    fireEvent.keyDown(shape!, { key: 'ArrowUp', altKey: true });
    expect(edits.place).toHaveBeenLastCalledWith(
      0,
      SHAPE,
      { moveX: 5, moveY: expect.closeTo(0.5), scaleY: 1.02 },
      'resized',
    );
    fireEvent.keyDown(shape!, { key: 'Delete' });
    expect(edits.remove).toHaveBeenCalledWith(0, SHAPE);
  });

  it('cuts a picture in cropping by its handles and by arrows, its outline as uncut shown', async () => {
    const { edits, layer } = setUp(new Map([[objectKey(0, 'o:1'), { cropTop: 0.5 }]]));
    const [, picture] = await screen.findAllByRole('button');
    act(() => edits.selection.set({ page: 0, object: PICTURE }));
    act(() => edits.cropping.set(true));
    expect(layer.querySelector('[data-pdf-object-handle="rotate"]')).toBeNull();
    expect(layer.querySelectorAll('[data-pdf-object-cropping]')).toHaveLength(8);
    // The outline as uncut reaches the picture's top as read; what is left ends half way.
    expect(layer.querySelector('[data-pdf-object-uncut]')!.getAttribute('points')).toBe(
      '120,192 240,192 240,112 120,112',
    );
    const left = layer.querySelector('[data-pdf-object-handle="-1,0"]')!;
    drag(left, [120, 620], [150, 620]);
    expect(edits.place).toHaveBeenLastCalledWith(
      0,
      PICTURE,
      { cropTop: 0.5, cropLeft: 0.25 },
      'cropped',
    );
    fireEvent.keyDown(picture!, { key: 'ArrowDown' });
    expect(edits.place).toHaveBeenLastCalledWith(
      0,
      PICTURE,
      { cropTop: 0.5, cropBottom: expect.closeTo(1 / 80) },
      'cropped',
    );
    fireEvent.keyDown(picture!, { key: 'ArrowUp', altKey: true });
    expect(edits.place).toHaveBeenLastCalledWith(
      0,
      PICTURE,
      { cropTop: expect.closeTo(0.5 - 1 / 80) },
      'cropped',
    );
  });

  it('reads the page’s objects once a drawer has drawn it, and shows none deleted', async () => {
    const { engine } = setUp();
    await waitFor(() => expect(engine.pageObjects).toHaveBeenCalledWith(0));
  });
});
