// @vitest-environment jsdom
// docs/specs/035-pdf-documents/building-fields.md "The field tools": every field of the page shows as a dashed box
// named with its type and name; with a tool in hand a drag draws a field and a press places one at its type's size;
// a field built here is pressed to select it, and Delete or ⌫ deletes it; a field of the file is shown, not changed.
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BUILT_FIELD_SIZES_PT,
  FieldBehaviour,
  PageName,
  type BuiltFieldType,
  type ObjectBounds,
  type PageField,
  type PageMatrix,
  type PageName as PageNameType,
} from '@livedoc/pdf-documents';
import type { PdfBuiltFieldEntry, PdfPageBuilding } from '@/lib/pdf-document/usePdfFieldBuilding';
import { PdfPageFieldBuilding } from './PdfPageFieldBuilding';

// The page shows at one CSS pixel a point, upright: page space's (x, y) shows at (x, 792 - y).
const UPRIGHT: PageMatrix = [1, 0, 0, -1, 0, 792];
const PAGE = PageName.ofObject(4);

const fileField = (name: string, rect: PageField['rect']): PageField => ({
  name,
  type: 'tick-box',
  rect,
  value: '',
  on: false,
  onValue: 'Yes',
  options: [],
  label: '',
  readOnly: false,
  required: false,
  hidden: false,
  visibility: 'visible',
  id: null,
  multiline: false,
  comb: false,
  maxLength: 0,
  password: false,
  severalChoices: false,
  signed: false,
  ownValue: false,
  behaviour: FieldBehaviour.none(),
});

const BUILT: PdfBuiltFieldEntry = {
  id: 'n:one',
  field: { type: 'text', name: 'Text 1', page: PAGE, rect: [72, 600, 216, 622], added: 1 },
};

let restore: () => void;
beforeEach(() => {
  const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    right: 612,
    bottom: 792,
    width: 612,
    height: 792,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
  restore = () => spy.mockRestore();
});
afterEach(() => restore());

function draw(
  tool: BuiltFieldType | null,
  selected: string | null = null,
  {
    entries = [BUILT],
    made = null,
    picked = selected ? [selected] : [],
    numbered = false,
    proposed,
    fileChanges = new Map(),
  }: {
    fileChanges?: PdfPageBuilding['fileChanges'];
    entries?: PdfBuiltFieldEntry[];
    made?: string | null;
    picked?: string[];
    numbered?: boolean;
    proposed?: PdfPageBuilding['proposed'];
  } = {},
) {
  const onMake = vi.fn<(index: number, rect: ObjectBounds) => void>();
  const onSelect = vi.fn<(id: string | null) => void>();
  const onRemove = vi.fn<(id: string) => void>();
  const onOpen = vi.fn<(id: string) => void>();
  const onPlace =
    vi.fn<
      (
        placements: readonly { id: string; rect: ObjectBounds }[],
        placed: 'moved' | 'resized',
      ) => void
    >();
  const onTouch = vi.fn<(ids: readonly string[], adding: boolean) => void>();
  const onPageBox = vi.fn<(page: PageNameType, box: ObjectBounds) => void>();
  const building: PdfPageBuilding = {
    tool,
    built: new Map([[PAGE, entries]]),
    selected,
    picked,
    made,
    onMake,
    onSelect,
    onTouch,
    onRemove,
    onPlace,
    onPageBox,
    onOpen,
    numbered,
    fileChanges,
    ...(proposed ? { proposed } : {}),
  };
  render(
    <PdfPageFieldBuilding
      index={2}
      page={PAGE}
      matrix={UPRIGHT}
      width={612}
      height={792}
      // The file shown reads the field built too: it is shown once, as built.
      fields={[
        fileField('agree', [300, 100, 314, 114]),
        { ...fileField('Text 1', BUILT.field.rect), type: 'text' },
        { ...fileField('size', [400, 100, 414, 114]), type: 'radio', id: 'o:9' },
      ]}
      built={entries}
      building={building}
    />,
  );
  const layer = document.querySelector<HTMLElement>('[data-pdf-field-building]')!;
  return { onMake, onSelect, onTouch, onRemove, onOpen, onPlace, onPageBox, layer };
}

describe('field building over a page', () => {
  it('names every field with its type and name, a field built once', () => {
    draw(null);
    expect(screen.getByRole('img', { name: 'Tick box: agree' })).not.toBeNull();
    expect(screen.getAllByRole('button', { name: 'Text field: Text 1' })).toHaveLength(1);
    expect(screen.queryByRole('img', { name: 'Text field: Text 1' })).toBeNull();
  });

  // building-fields.md "A field of the file": a press on its place selects it, a double-click opens Field on it; it
  // is moved and deleted as one built here; locked, never moved.
  it('selects, opens, moves and deletes a place of a field of the file', () => {
    const SIZE: PdfBuiltFieldEntry = {
      id: 'o:9',
      ofFile: true,
      field: {
        type: 'radio',
        name: 'size',
        page: PAGE,
        rect: [400, 100, 414, 114],
        added: 0,
        option: 'S',
      },
    };
    const { onSelect, onOpen, onPlace, onRemove } = draw(null, 'o:9', { entries: [BUILT, SIZE] });
    const place = screen.getByRole('button', { name: 'Radio button: size' });
    expect(place.getAttribute('aria-pressed')).toBe('true');
    expect(place.getAttribute('data-pdf-file-field')).toBe('o:9');
    expect(screen.queryByRole('img', { name: 'Radio button: size' })).toBeNull();
    fireEvent.pointerDown(place, {
      button: 0,
      shiftKey: true,
      clientX: 405,
      clientY: 685,
      pointerId: 1,
    });
    expect(onSelect).toHaveBeenCalledWith('o:9', true);
    fireEvent.doubleClick(place);
    expect(onOpen).toHaveBeenCalledWith('o:9');
    fireEvent.keyDown(place, { key: 'ArrowRight' });
    expect(onPlace).toHaveBeenCalledWith([{ id: 'o:9', rect: [401, 100, 415, 114] }], 'moved');
    fireEvent.keyDown(place, { key: 'Delete' });
    expect(onRemove).toHaveBeenCalledWith('o:9');
  });

  it('never moves a locked place of a field of the file', () => {
    const SIZE: PdfBuiltFieldEntry = {
      id: 'o:9',
      ofFile: true,
      field: {
        type: 'radio',
        name: 'size',
        page: PAGE,
        rect: [400, 100, 414, 114],
        added: 0,
        option: 'S',
        locked: true,
      },
    };
    const { onPlace } = draw(null, 'o:9', { entries: [SIZE] });
    const place = screen.getByRole('button', { name: 'Radio button: size, locked' });
    fireEvent.keyDown(place, { key: 'ArrowRight' });
    expect(onPlace).not.toHaveBeenCalled();
    expect(document.querySelector('[data-pdf-built-field-handle]')).toBeNull();
  });

  it('places a field of its type’s size from a press, its top left at the press', () => {
    const { onMake, layer } = draw('list');
    fireEvent.pointerDown(layer, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(layer, { clientX: 100, clientY: 100, pointerId: 1 });
    const { width, height } = BUILT_FIELD_SIZES_PT.list;
    expect(onMake).toHaveBeenCalledWith(2, [100, 692 - height, 100 + width, 692]);
  });

  it('keeps a field placed near an edge on the page', () => {
    const { onMake, layer } = draw('signature');
    fireEvent.pointerDown(layer, { button: 0, clientX: 600, clientY: 780, pointerId: 1 });
    fireEvent.pointerUp(layer, { clientX: 600, clientY: 780, pointerId: 1 });
    const { width, height } = BUILT_FIELD_SIZES_PT.signature;
    expect(onMake).toHaveBeenCalledWith(2, [612 - width, 0, 612, height]);
  });

  it('draws a field with a drag, shown as it goes', () => {
    const { onMake, layer } = draw('text');
    fireEvent.pointerDown(layer, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(layer, { clientX: 250, clientY: 140, pointerId: 1 });
    expect(document.querySelector('[data-pdf-field-drawing]')).not.toBeNull();
    fireEvent.pointerUp(layer, { clientX: 250, clientY: 140, pointerId: 1 });
    expect(onMake).toHaveBeenCalledWith(2, [100, 652, 250, 692]);
  });

  it('makes nothing narrower than an object may be, nor with no tool in hand', () => {
    const { onMake, layer } = draw('text');
    fireEvent.pointerDown(layer, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(layer, { clientX: 300, clientY: 101, pointerId: 1 });
    fireEvent.pointerUp(layer, { clientX: 300, clientY: 101, pointerId: 1 });
    expect(onMake).not.toHaveBeenCalled();
  });

  it('makes nothing with no tool in hand: a press there selects none', () => {
    const { onMake, onSelect, layer } = draw(null, BUILT.id);
    fireEvent.pointerDown(layer, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(layer, { clientX: 100, clientY: 100, pointerId: 1 });
    expect(onMake).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it('selects a field built by a press, making none, and deletes it with Delete or ⌫', () => {
    const { onMake, onSelect, onRemove } = draw('text');
    const box = screen.getByRole('button', { name: 'Text field: Text 1' });
    expect(box.getAttribute('aria-pressed')).toBe('false');
    fireEvent.pointerDown(box, { button: 0, pointerId: 1 });
    expect(onSelect).toHaveBeenCalledWith(BUILT.id, false);
    expect(onMake).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: 'Backspace' });
    fireEvent.keyDown(box, { key: 'Delete' });
    expect(onRemove).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(box, { key: 'a' });
    expect(onRemove).toHaveBeenCalledTimes(2);
  });

  // building-fields.md "Properties": a double-click on a field built here opens its properties.
  it('opens a field built’s properties with a double-click', () => {
    const { onOpen } = draw(null);
    fireEvent.doubleClick(screen.getByRole('button', { name: 'Text field: Text 1' }));
    expect(onOpen).toHaveBeenCalledWith(BUILT.id);
  });

  // building-fields.md "Arranging fields": Moving and resizing.
  it('moves a field built by a drag, written once let go, whatever tool is in hand', () => {
    const { onPlace, onMake } = draw('text');
    const box = screen.getByRole('button', { name: 'Text field: Text 1' });
    fireEvent.pointerDown(box, { button: 0, clientX: 100, clientY: 180, pointerId: 1 });
    fireEvent.pointerMove(box, { clientX: 130, clientY: 160, pointerId: 1 });
    expect(onPlace).not.toHaveBeenCalled();
    fireEvent.pointerUp(box, { clientX: 130, clientY: 160, pointerId: 1 });
    expect(onPlace).toHaveBeenCalledWith([{ id: BUILT.id, rect: [102, 620, 246, 642] }], 'moved');
    expect(onMake).not.toHaveBeenCalled();
  });

  // building-fields.md "Arranging fields": Guides.
  it('snaps a move to the page’s margin, showing the guides it meets until let go', () => {
    const { onPlace } = draw(null, BUILT.id);
    const box = screen.getByRole('button', { name: 'Text field: Text 1' });
    // From left 72: 38 left lands at 34, within 6 of the margin at 36; 3 down lands its top at 173.
    fireEvent.pointerDown(box, { button: 0, clientX: 100, clientY: 180, pointerId: 1 });
    fireEvent.pointerMove(box, { clientX: 62, clientY: 183, pointerId: 1 });
    const guides = document.querySelectorAll('[data-pdf-field-guide="x"]');
    expect(guides).toHaveLength(1);
    expect(guides[0]!.getAttribute('x1')).toBe('36');
    fireEvent.pointerUp(box, { clientX: 62, clientY: 183, pointerId: 1 });
    expect(onPlace).toHaveBeenCalledWith([{ id: BUILT.id, rect: [36, 597, 180, 619] }], 'moved');
    expect(document.querySelector('[data-pdf-field-guide]')).toBeNull();
  });

  it('snaps no move while ⌘ or Ctrl is held, nor a handle’s drag', () => {
    const { onPlace } = draw(null, BUILT.id);
    const box = screen.getByRole('button', { name: 'Text field: Text 1' });
    fireEvent.pointerDown(box, { button: 0, clientX: 100, clientY: 180, pointerId: 1 });
    fireEvent.pointerMove(box, { clientX: 62, clientY: 183, pointerId: 1, metaKey: true });
    expect(document.querySelector('[data-pdf-field-guide]')).toBeNull();
    fireEvent.pointerUp(box, { clientX: 62, clientY: 183, pointerId: 1 });
    expect(onPlace).toHaveBeenLastCalledWith(
      [{ id: BUILT.id, rect: [34, 597, 178, 619] }],
      'moved',
    );
    const handle = document.querySelector<HTMLElement>('[data-pdf-built-field-handle="w"]')!;
    fireEvent.pointerDown(handle, { button: 0, clientX: 72, clientY: 181, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 38, clientY: 181, pointerId: 1 });
    expect(document.querySelector('[data-pdf-field-guide]')).toBeNull();
  });

  it('takes a side to the pointer by its handle, the opposite one staying', () => {
    const { onPlace } = draw(null, BUILT.id);
    const handle = document.querySelector<HTMLElement>('[data-pdf-built-field-handle="e"]')!;
    fireEvent.pointerDown(handle, { button: 0, clientX: 216, clientY: 181, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 300, clientY: 181, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 300, clientY: 181, pointerId: 1 });
    expect(onPlace).toHaveBeenCalledWith([{ id: BUILT.id, rect: [72, 600, 300, 622] }], 'resized');
  });

  it('puts a dragged field back on Escape, writing nothing', () => {
    const { onPlace } = draw(null, BUILT.id);
    const box = screen.getByRole('button', { name: 'Text field: Text 1' });
    fireEvent.pointerDown(box, { button: 0, clientX: 100, clientY: 180, pointerId: 1 });
    fireEvent.pointerMove(box, { clientX: 160, clientY: 180, pointerId: 1 });
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.pointerUp(box, { clientX: 160, clientY: 180, pointerId: 1 });
    expect(onPlace).not.toHaveBeenCalled();
  });

  // building-fields.md "Arranging fields": The keys.
  it('moves a focused field with an arrow, ⇧ further, and resizes it with ⌥', () => {
    const { onPlace } = draw(null, BUILT.id);
    const box = screen.getByRole('button', { name: 'Text field: Text 1' });
    fireEvent.keyDown(box, { key: 'ArrowUp' });
    expect(onPlace).toHaveBeenLastCalledWith(
      [{ id: BUILT.id, rect: [72, 601, 216, 623] }],
      'moved',
    );
    fireEvent.keyDown(box, { key: 'ArrowRight', shiftKey: true });
    expect(onPlace).toHaveBeenLastCalledWith(
      [{ id: BUILT.id, rect: [82, 600, 226, 622] }],
      'moved',
    );
    fireEvent.keyDown(box, { key: 'ArrowDown', altKey: true });
    expect(onPlace).toHaveBeenLastCalledWith(
      [{ id: BUILT.id, rect: [72, 599, 216, 622] }],
      'resized',
    );
  });

  it('never moves a locked field: no handles, a drag and the keys only select it', () => {
    const locked: PdfBuiltFieldEntry = {
      ...BUILT,
      field: { ...BUILT.field, locked: true as const },
    };
    const { onPlace, onSelect } = draw(null, null, { entries: [locked] });
    const box = screen.getByRole('button', { name: 'Text field: Text 1, locked' });
    expect(document.querySelector('[data-pdf-built-field-handle]')).toBeNull();
    fireEvent.pointerDown(box, { button: 0, clientX: 100, clientY: 180, pointerId: 1 });
    fireEvent.pointerMove(box, { clientX: 160, clientY: 180, pointerId: 1 });
    fireEvent.pointerUp(box, { clientX: 160, clientY: 180, pointerId: 1 });
    fireEvent.keyDown(box, { key: 'ArrowLeft' });
    expect(onSelect).toHaveBeenCalledWith(BUILT.id, false);
    expect(onPlace).not.toHaveBeenCalled();
  });

  it('focuses a field just made, and one pressed', () => {
    draw(null, BUILT.id, { made: BUILT.id });
    expect(document.activeElement?.getAttribute('data-pdf-built-field')).toBe(BUILT.id);
  });

  // building-fields.md "Arranging fields": Several selected, With several selected.
  const OTHER: PdfBuiltFieldEntry = {
    id: 'n:two',
    field: {
      type: 'tick-box',
      name: 'Tick box 1',
      page: PAGE,
      rect: [300, 600, 314, 614],
      added: 2,
      option: 'Yes',
    },
  };
  const BOTH = { entries: [BUILT, OTHER], picked: [BUILT.id, OTHER.id] };

  it('adds or takes out a field by ⇧ with a press, moving none', () => {
    const { onSelect, onPlace } = draw(null, BUILT.id, BOTH);
    const tick = screen.getByRole('button', { name: 'Tick box: Tick box 1' });
    fireEvent.pointerDown(tick, {
      button: 0,
      shiftKey: true,
      clientX: 305,
      clientY: 185,
      pointerId: 1,
    });
    fireEvent.pointerMove(tick, { clientX: 345, clientY: 185, pointerId: 1 });
    fireEvent.pointerUp(tick, { clientX: 345, clientY: 185, pointerId: 1 });
    expect(onSelect).toHaveBeenCalledWith(OTHER.id, true);
    expect(onPlace).not.toHaveBeenCalled();
  });

  it('selects what a rectangle touches with no tool in hand, ⇧ adding', () => {
    const { onTouch, layer } = draw(null, null, { entries: [BUILT, OTHER] });
    // From (60, 160) to (250, 200) as the page shows: Text 1 at 72..216 by 170..192 is touched, the tick box not.
    fireEvent.pointerDown(layer, {
      button: 0,
      shiftKey: true,
      clientX: 60,
      clientY: 160,
      pointerId: 1,
    });
    fireEvent.pointerMove(layer, { clientX: 250, clientY: 200, pointerId: 1 });
    expect(document.querySelector('[data-pdf-field-drawing]')).not.toBeNull();
    fireEvent.pointerUp(layer, { clientX: 250, clientY: 200, pointerId: 1 });
    expect(onTouch).toHaveBeenCalledWith([BUILT.id], true);
  });

  it('moves several selected as one by a drag, each shown selected and none showing handles', () => {
    const { onPlace } = draw(null, BUILT.id, BOTH);
    expect(document.querySelector('[data-pdf-built-field-handle]')).toBeNull();
    for (const name of ['Text field: Text 1', 'Tick box: Tick box 1'])
      expect(screen.getByRole('button', { name }).getAttribute('aria-pressed')).toBe('true');
    const box = screen.getByRole('button', { name: 'Text field: Text 1' });
    fireEvent.pointerDown(box, { button: 0, clientX: 100, clientY: 180, pointerId: 1 });
    fireEvent.pointerMove(box, { clientX: 110, clientY: 170, pointerId: 1 });
    // The other follows as it goes.
    const tick = screen.getByRole('button', { name: 'Tick box: Tick box 1' }).parentElement!;
    expect(parseFloat(tick.style.left)).toBeCloseTo((310 / 612) * 100, 3);
    fireEvent.pointerUp(box, { clientX: 110, clientY: 170, pointerId: 1 });
    expect(onPlace).toHaveBeenCalledWith(
      [
        { id: BUILT.id, rect: [82, 610, 226, 632] },
        { id: OTHER.id, rect: [310, 610, 324, 624] },
      ],
      'moved',
    );
  });

  it('moves several by the keys as one, held on the page, and resizes none', () => {
    const { onPlace } = draw(null, BUILT.id, BOTH);
    const box = screen.getByRole('button', { name: 'Text field: Text 1' });
    fireEvent.keyDown(box, { key: 'ArrowLeft', shiftKey: true });
    expect(onPlace).toHaveBeenLastCalledWith(
      [
        { id: BUILT.id, rect: [62, 600, 206, 622] },
        { id: OTHER.id, rect: [290, 600, 304, 614] },
      ],
      'moved',
    );
    fireEvent.keyDown(box, { key: 'ArrowRight', altKey: true });
    expect(onPlace).toHaveBeenCalledTimes(1);
  });

  it('leaves a locked field among several where it stands', () => {
    const locked: PdfBuiltFieldEntry = {
      ...OTHER,
      field: { ...OTHER.field, locked: true as const },
    };
    const { onPlace } = draw(null, BUILT.id, { entries: [BUILT, locked], picked: BOTH.picked });
    fireEvent.keyDown(screen.getByRole('button', { name: 'Text field: Text 1' }), {
      key: 'ArrowUp',
    });
    expect(onPlace).toHaveBeenCalledWith([{ id: BUILT.id, rect: [72, 601, 216, 623] }], 'moved');
  });

  // building-fields.md "Tab order and calculation order": Show tab order.
  it('numbers each place in the page’s tab order while Show tab order is on', () => {
    draw(null, null, { numbered: true });
    const numbers = [...document.querySelectorAll('[data-pdf-tab-number]')].map((each) =>
      each.getAttribute('data-pdf-tab-number'),
    );
    // The fields read: agree first, then Text 1, built here, then size.
    expect(numbers.toSorted()).toEqual(['1', '2', '3']);
    expect(
      screen
        .getByRole('button', { name: 'Text field: Text 1' })
        .querySelector('[data-pdf-tab-number]')
        ?.getAttribute('data-pdf-tab-number'),
    ).toBe('2');
  });

  // building-fields.md "Detecting fields": each proposal on its page as a dashed box with its name, one unticked faint.
  it('shows the fields Detect fields proposes on the page', () => {
    const proposal = {
      key: 'd0',
      page: 2,
      type: 'text' as const,
      rect: [72, 500, 272, 518] as const,
      name: 'Surname',
      comb: null,
      option: '',
      ticked: false,
    };
    draw(null, null, { proposed: (page) => (page === PAGE ? [proposal] : []) });
    const box = document.querySelector<HTMLElement>('[data-pdf-proposed-box="Surname"]')!;
    expect(box.textContent).toBe('Surname');
    expect(box.className).toContain('opacity-40');
  });

  it('numbers none while Show tab order is off', () => {
    draw(null);
    expect(document.querySelector('[data-pdf-tab-number]')).toBeNull();
  });

  it('tells building the page’s box, as drawn', () => {
    const { onPageBox } = draw(null);
    expect(onPageBox).toHaveBeenCalledWith(PAGE, [0, 0, 612, 792]);
  });

  // A field moved, before the file shown is written again: its old widget is never a field of the file.
  it('shows no field of the file where a field built stood a moment ago', () => {
    const building = {
      built: new Map([[PAGE, [BUILT]]]),
      picked: [],
      selected: null,
      made: null,
      tool: null,
      numbered: false,
      fileChanges: new Map(),
    };
    const props = (entry: PdfBuiltFieldEntry) => ({
      index: 2,
      page: PAGE,
      matrix: UPRIGHT,
      width: 612,
      height: 792,
      fields: [{ ...fileField('Text 1', BUILT.field.rect), type: 'text' as const }],
      built: [entry],
      building: { ...building, ...HANDLERS } as PdfPageBuilding,
    });
    const view = render(<PdfPageFieldBuilding {...props(BUILT)} />);
    const moved = { ...BUILT, field: { ...BUILT.field, rect: [80, 600, 224, 622] as const } };
    view.rerender(<PdfPageFieldBuilding {...props(moved)} />);
    expect(screen.queryByRole('img', { name: 'Text field: Text 1' })).toBeNull();
  });
});

const HANDLERS = {
  onMake: () => {},
  onSelect: () => {},
  onTouch: () => {},
  onRemove: () => {},
  onPlace: () => {},
  onPageBox: () => {},
  onOpen: () => {},
};
