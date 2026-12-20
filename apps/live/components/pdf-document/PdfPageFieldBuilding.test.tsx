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
  { entry = BUILT, made = null }: { entry?: PdfBuiltFieldEntry; made?: string | null } = {},
) {
  const onMake = vi.fn<(index: number, rect: ObjectBounds) => void>();
  const onSelect = vi.fn<(id: string | null) => void>();
  const onRemove = vi.fn<(id: string) => void>();
  const onOpen = vi.fn<(id: string) => void>();
  const onPlace = vi.fn<(id: string, rect: ObjectBounds, placed: 'moved' | 'resized') => void>();
  const building: PdfPageBuilding = {
    tool,
    built: new Map([[PAGE, [entry]]]),
    selected,
    made,
    onMake,
    onSelect,
    onRemove,
    onPlace,
    onOpen,
  };
  render(
    <PdfPageFieldBuilding
      index={2}
      matrix={UPRIGHT}
      width={612}
      height={792}
      // The file shown reads the field built too: it is shown once, as built.
      fields={[
        fileField('agree', [300, 100, 314, 114]),
        { ...fileField('Text 1', BUILT.field.rect), type: 'text' },
      ]}
      built={[entry]}
      building={building}
    />,
  );
  const layer = document.querySelector<HTMLElement>('[data-pdf-field-building]')!;
  return { onMake, onSelect, onRemove, onOpen, onPlace, layer };
}

describe('field building over a page', () => {
  it('names every field with its type and name, a field built once', () => {
    draw(null);
    expect(screen.getByRole('img', { name: 'Tick box: agree' })).not.toBeNull();
    expect(screen.getAllByRole('button', { name: 'Text field: Text 1' })).toHaveLength(1);
    expect(screen.queryByRole('img', { name: 'Text field: Text 1' })).toBeNull();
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

  it('takes no press with no tool in hand', () => {
    const { onMake, layer } = draw(null);
    fireEvent.pointerDown(layer, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(layer, { clientX: 100, clientY: 100, pointerId: 1 });
    expect(onMake).not.toHaveBeenCalled();
    expect(layer.className).toContain('pointer-events-none');
  });

  it('selects a field built by a press, making none, and deletes it with Delete or ⌫', () => {
    const { onMake, onSelect, onRemove } = draw('text', BUILT.id);
    const box = screen.getByRole('button', { name: 'Text field: Text 1' });
    expect(box.getAttribute('aria-pressed')).toBe('true');
    fireEvent.pointerDown(box, { button: 0 });
    expect(onSelect).toHaveBeenCalledWith(BUILT.id);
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
    expect(onPlace).toHaveBeenCalledWith(BUILT.id, [102, 620, 246, 642], 'moved');
    expect(onMake).not.toHaveBeenCalled();
  });

  it('takes a side to the pointer by its handle, the opposite one staying', () => {
    const { onPlace } = draw(null, BUILT.id);
    const handle = document.querySelector<HTMLElement>('[data-pdf-built-field-handle="e"]')!;
    fireEvent.pointerDown(handle, { button: 0, clientX: 216, clientY: 181, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 300, clientY: 181, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 300, clientY: 181, pointerId: 1 });
    expect(onPlace).toHaveBeenCalledWith(BUILT.id, [72, 600, 300, 622], 'resized');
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
    expect(onPlace).toHaveBeenLastCalledWith(BUILT.id, [72, 601, 216, 623], 'moved');
    fireEvent.keyDown(box, { key: 'ArrowRight', shiftKey: true });
    expect(onPlace).toHaveBeenLastCalledWith(BUILT.id, [82, 600, 226, 622], 'moved');
    fireEvent.keyDown(box, { key: 'ArrowDown', altKey: true });
    expect(onPlace).toHaveBeenLastCalledWith(BUILT.id, [72, 599, 216, 622], 'resized');
  });

  it('never moves a locked field: no handles, a drag and the keys only select it', () => {
    const locked: PdfBuiltFieldEntry = {
      ...BUILT,
      field: { ...BUILT.field, locked: true as const },
    };
    const { onPlace, onSelect } = draw(null, BUILT.id, { entry: locked });
    const box = screen.getByRole('button', { name: 'Text field: Text 1, locked' });
    expect(document.querySelector('[data-pdf-built-field-handle]')).toBeNull();
    fireEvent.pointerDown(box, { button: 0, clientX: 100, clientY: 180, pointerId: 1 });
    fireEvent.pointerMove(box, { clientX: 160, clientY: 180, pointerId: 1 });
    fireEvent.pointerUp(box, { clientX: 160, clientY: 180, pointerId: 1 });
    fireEvent.keyDown(box, { key: 'ArrowLeft' });
    expect(onSelect).toHaveBeenCalledWith(BUILT.id);
    expect(onPlace).not.toHaveBeenCalled();
  });

  it('focuses a field just made, and one pressed', () => {
    draw(null, BUILT.id, { made: BUILT.id });
    expect(document.activeElement?.getAttribute('data-pdf-built-field')).toBe(BUILT.id);
  });
});
