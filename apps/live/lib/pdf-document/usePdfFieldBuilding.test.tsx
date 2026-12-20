// @vitest-environment jsdom
// building-fields.md "The field tools": Prepare fields and Insert > Field ▸ turn building on, a draw or a press makes
// a field of the tool in hand named by its word and a number, one undo step, selected; Delete deletes the one built
// selected; F, ⇧F and Escape take and put down the tools; leaving Editing turns building off.
import { act, renderHook } from '@testing-library/react';
import { useState, type KeyboardEvent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PageName,
  PDF_MAX_FIELDS,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  type BuiltFieldType,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { pageField } from '@/lib/testing/page-field';
import { track } from '@/lib/telemetry';
import { resetFieldPick } from './pdf-field-tools';
import { PdfFieldGridCopy } from './usePdfFieldCopies';
import { INSERT_FIELD, PREPARE_FIELDS } from './pdf-menus';
import { FIELD_TOOLS } from './pdf-toolbar';
import { usePdfFieldBuilding, type PdfFieldBuildingLive } from './usePdfFieldBuilding';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const PAGES = [{ name: PageName.ofObject(4) }, { name: PageName.ofObject(9) }];
const RECT = [72, 700, 216, 722] as const;

beforeEach(() => {
  localStorage.clear();
  resetFieldPick();
});
afterEach(() => vi.clearAllMocks());

function setUp(initial: { offered?: boolean; fileNames?: readonly string[]; undo?: boolean } = {}) {
  const doc = PdfLiveChanges.load();
  const steps: string[] = [];
  const live: PdfFieldBuildingLive = {
    doc,
    pages: PAGES,
    undo:
      initial.undo === false
        ? null
        : {
            step: (place, act) => {
              steps.push(place.page);
              return act();
            },
          },
  };
  const view = renderHook(
    (props: { offered: boolean; fileNames: readonly string[] }) => {
      const [on, setOn] = useState(false);
      return usePdfFieldBuilding({
        live,
        offered: props.offered,
        on,
        setOn,
        fileFields: [props.fileNames.map((name) => pageField({ name }))],
      });
    },
    { initialProps: { offered: initial.offered ?? true, fileNames: initial.fileNames ?? [] } },
  );
  const run = (id: string) => act(() => view.result.current.actions[id]!.run());
  const press = (key: string, shiftKey = false) => {
    let taken = false;
    act(() => {
      taken = view.result.current.onKey({
        key,
        shiftKey,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        preventDefault: () => {},
      } as KeyboardEvent<HTMLElement>);
    });
    return taken;
  };
  const make = (index = 0) => act(() => view.result.current.building!.onMake(index, RECT));
  const built = () => [...PdfLiveChanges.builtFields(doc).values()];
  return { doc, view, run, press, make, built, steps };
}

describe('field building', () => {
  it('is turned on and off by Prepare fields, checked while on', () => {
    const { view, run } = setUp();
    expect(view.result.current.building).toBeNull();
    expect(view.result.current.actions[PREPARE_FIELDS]!.checked).toBe(false);
    run(PREPARE_FIELDS);
    expect(view.result.current.building).toMatchObject({ tool: null, selected: null });
    expect(view.result.current.actions[PREPARE_FIELDS]!.checked).toBe(true);
    expect(debugLog).toHaveBeenCalledWith('[pdf] field-building state=on');
    run(PREPARE_FIELDS);
    expect(view.result.current.building).toBeNull();
    expect(debugLog).toHaveBeenCalledWith('[pdf] field-building state=off');
  });

  it('is turned on with a tool by Insert > Field ▸, the item checked', () => {
    const { view, run } = setUp();
    run(INSERT_FIELD.dropdown);
    expect(view.result.current.building?.tool).toBe('dropdown');
    expect(view.result.current.actions[INSERT_FIELD.dropdown]!.checked).toBe(true);
    expect(view.result.current.actions[INSERT_FIELD.text]!.checked).toBe(false);
  });

  it('offers nothing outside Editing, and turns off on leaving it', () => {
    const { view, run } = setUp();
    run(PREPARE_FIELDS);
    view.rerender({ offered: false, fileNames: [] });
    expect(view.result.current.building).toBeNull();
    expect(view.result.current.actions).toEqual({});
    expect(view.result.current.choices).toEqual({});
    view.rerender({ offered: true, fileNames: [] });
    expect(view.result.current.building).toBeNull();
  });

  it('makes a field of the tool in hand, one undo step, named past the numbers taken, and selects it', () => {
    const { doc, view, run, make, built, steps } = setUp({ fileNames: ['Text 4', 'Date 9'] });
    run(INSERT_FIELD.text);
    make(1);
    expect(built()).toEqual([
      expect.objectContaining({ type: 'text', name: 'Text 5', page: PAGES[1]!.name, rect: RECT }),
    ]);
    expect(steps).toEqual([PAGES[1]!.name]);
    const [id] = [...PdfLiveChanges.builtFields(doc).keys()];
    expect(view.result.current.building?.selected).toBe(id);
    make(0);
    expect(built().map(({ name }) => name)).toEqual(['Text 5', 'Text 6']);
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Field.Text');
    expect(debugLog).toHaveBeenCalledWith('[pdf] built-field-added type=text page=2');
  });

  it('makes each type with its defaults and telemetry name', () => {
    const names: Record<BuiltFieldType, string> = {
      text: 'Text',
      date: 'Date',
      'tick-box': 'TickBox',
      radio: 'Radio',
      dropdown: 'Dropdown',
      list: 'List',
      picture: 'Picture',
      button: 'Button',
      signature: 'Signature',
    };
    const { run, make, built } = setUp();
    for (const type of Object.keys(names) as BuiltFieldType[]) {
      run(INSERT_FIELD[type]);
      make();
      expect(track).toHaveBeenCalledWith('Pdf', 'Added', `Field.${names[type]}`);
    }
    // Made within one millisecond, they stand in any order.
    expect(built().map(({ name }) => name)).toEqual(
      expect.arrayContaining([
        'Text 1',
        'Date 1',
        'Tick box 1',
        'Radio 1',
        'Dropdown 1',
        'List 1',
        'Picture 1',
        'Button 1',
        'Signature 1',
      ]),
    );
  });

  it('makes nothing with no tool in hand, and none past PDF_MAX_FIELDS', () => {
    const { run, make, built } = setUp({
      fileNames: Array.from({ length: PDF_MAX_FIELDS }, (_, at) => `f${at}`),
    });
    run(PREPARE_FIELDS);
    make();
    expect(built()).toEqual([]);
    run(INSERT_FIELD.text);
    make();
    expect(built()).toEqual([]);
    expect(debugLog).toHaveBeenCalledWith('[pdf] field-refused reason=limit');
  });

  it('deletes the selected field built with Delete, one undo step', () => {
    const { view, run, make, built, press, steps } = setUp();
    run(INSERT_FIELD.list);
    make();
    expect(press('Delete')).toBe(true);
    expect(built()).toEqual([]);
    expect(steps).toHaveLength(2);
    expect(view.result.current.building?.selected).toBeNull();
    expect(track).toHaveBeenCalledWith('Pdf', 'Deleted', 'Field');
    expect(debugLog).toHaveBeenCalledWith('[pdf] built-field-deleted page=1');
    // Nothing selected: Delete is not building's.
    expect(press('Backspace')).toBe(false);
  });

  // building-fields.md "Arranging fields": Moving and resizing.
  it('moves or resizes a field built, one undo step, selecting it and focusing the one just made', () => {
    const { doc, view, run, make, built, steps } = setUp();
    run(INSERT_FIELD.text);
    make();
    const [id] = [...PdfLiveChanges.builtFields(doc).keys()];
    expect(view.result.current.building?.made).toBe(id);
    act(() => view.result.current.building!.onSelect(null));
    expect(view.result.current.building?.made).toBeNull();
    act(() =>
      view.result.current.building!.onPlace([{ id: id!, rect: [80, 690, 224, 712] }], 'moved'),
    );
    expect(built()[0]?.rect).toEqual([80, 690, 224, 712]);
    expect(view.result.current.building?.selected).toBe(id);
    expect(steps).toHaveLength(2);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Field.Moved');
    expect(debugLog).toHaveBeenCalledWith('[pdf] built-field-placed how=moved count=1 page=1');
    act(() =>
      view.result.current.building!.onPlace([{ id: id!, rect: [80, 690, 300, 712] }], 'resized'),
    );
    expect(built()[0]?.rect).toEqual([80, 690, 300, 712]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Field.Resized');
  });

  it('refuses to move a locked field, saying why', () => {
    const { doc, view, run, make, built } = setUp();
    run(INSERT_FIELD.text);
    make();
    const [id] = [...PdfLiveChanges.builtFields(doc).keys()];
    PdfChangeset.apply(doc, [
      PdfChange.changeBuiltField(id!, { set: { locked: true }, unset: [] })!,
    ]);
    act(() =>
      view.result.current.building!.onPlace([{ id: id!, rect: [80, 690, 224, 712] }], 'moved'),
    );
    expect(built()[0]?.rect).toEqual(RECT);
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] built-field-failed page=1 reason=pdf_field_locked',
    );
    expect(track).not.toHaveBeenCalledWith('Pdf', 'Changed', 'Field.Moved');
  });

  // building-fields.md "Arranging fields": Several selected, With several selected, Aligning, The align keys.
  /** Two text fields made on the first page, the second at `at`; both selected, the first the key field. */
  function twoSelected(at: readonly [number, number, number, number] = [300, 600, 444, 622]) {
    const setup = setUp();
    setup.run(INSERT_FIELD.text);
    setup.make();
    act(() => setup.view.result.current.building!.onMake(0, at));
    // A live map's keys hold no order: each is found by its rectangle.
    const fields = [...PdfLiveChanges.builtFields(setup.doc)];
    const idAt = (rect: readonly number[]) =>
      fields.find(([, field]) => field.rect.every((side, i) => side === rect[i]))![0];
    const [first, second] = [idAt(RECT), idAt(at)];
    act(() => setup.view.result.current.building!.onSelect(first));
    act(() => setup.view.result.current.building!.onSelect(second, true));
    act(() => setup.view.result.current.building!.onPageBox(PAGES[0]!.name, [0, 0, 612, 792]));
    const rectOf = (id: string) => PdfLiveChanges.builtFields(setup.doc).get(id)?.rect;
    return { ...setup, first, second, rectOf };
  }

  it('selects several by ⇧ and a press, or a rectangle, the key field first', () => {
    const { view, first, second } = twoSelected();
    expect(view.result.current.building?.picked).toEqual([first, second]);
    expect(view.result.current.building?.selected).toBe(first);
    act(() => view.result.current.building!.onSelect(first, true));
    expect(view.result.current.building?.picked).toEqual([second]);
    act(() => view.result.current.building!.onTouch([first, second], false));
    expect(view.result.current.building?.picked).toEqual([first, second]);
  });

  it('deletes every field selected, one undo step', () => {
    const { view, built, steps, first } = twoSelected();
    const before = steps.length;
    act(() => view.result.current.building!.onRemove(first));
    expect(built()).toEqual([]);
    expect(steps).toHaveLength(before + 1);
    expect(view.result.current.building?.picked).toEqual([]);
  });

  it('aligns, centres and matches what is selected by the items, one undo step each', () => {
    const { view, run, first, second, rectOf } = twoSelected([300, 650, 400, 672]);
    run('align-objects-top');
    expect(rectOf(first)).toEqual([72, 700, 216, 722]);
    expect(rectOf(second)).toEqual([300, 700, 400, 722]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Field.Aligned');
    expect(debugLog).toHaveBeenCalledWith('[pdf] built-field-placed how=aligned count=1 page=1');
    // Aligned already: dimmed.
    expect(view.result.current.actions['align-objects-top']?.disabled).toBe(true);
    run('match-size-width');
    expect(rectOf(second)).toEqual([278, 700, 422, 722]);
    run('centre-on-page-up');
    expect(rectOf(first)).toEqual([72, 385, 216, 407]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Field.Centred');
    // Two are not distributed.
    expect(view.result.current.actions['distribute-horizontally']?.disabled).toBe(true);
  });

  it('aligns by L, R, T and B and centres by ⇧H and ⇧V while fields are selected', () => {
    const { press, first, second, rectOf } = twoSelected([300, 650, 400, 672]);
    expect(press('l')).toBe(true);
    expect(rectOf(second)).toEqual([72, 650, 172, 672]);
    expect(press('H', true)).toBe(true);
    // Around both: 72..216 across, its middle 144; the page's 306.
    expect(rectOf(first)).toEqual([234, 700, 378, 722]);
  });

  it('leaves a locked field where it stands as the others are aligned', () => {
    const { doc, run, first, second, rectOf } = twoSelected([300, 650, 400, 672]);
    PdfChangeset.apply(doc, [
      PdfChange.changeBuiltField(second, { set: { locked: true }, unset: [] })!,
    ]);
    run('align-objects-bottom');
    expect(rectOf(first)).toEqual([72, 650, 216, 672]);
    expect(rectOf(second)).toEqual([300, 650, 400, 672]);
  });

  // building-fields.md "Arranging fields": Duplicate.
  it('duplicates what is selected a step on, each its own field, the copies selected, one undo step', () => {
    const { view, run, built, steps, first, second } = twoSelected();
    const before = steps.length;
    run('duplicate');
    expect(steps).toHaveLength(before + 1);
    const names = built()
      .map(({ name }) => name)
      .toSorted();
    expect(names).toEqual(['Text 1', 'Text 2', 'Text 3', 'Text 4']);
    const picked = view.result.current.building!.picked;
    expect(picked).toHaveLength(2);
    expect(picked).not.toContain(first);
    expect(picked).not.toContain(second);
    expect(track).toHaveBeenCalledWith('Pdf', 'Duplicated', 'Fields');
    expect(debugLog).toHaveBeenCalledWith('[pdf] built-fields-duplicated count=2 page=1');
  });

  // building-fields.md "Arranging fields": The copies' grid.
  it('fills a grid of copies of what is selected, one undo step, selecting them all', () => {
    const { view, run, built, steps, first, second } = twoSelected([300, 600, 444, 622]);
    run('create-field-copies');
    expect(view.result.current.grid.asking).toBe(true);
    const before = steps.length;
    let problem: unknown;
    act(() => {
      problem = view.result.current.grid.make({
        across: '1',
        down: '3',
        gapAcross: '0',
        gapDown: '0',
      });
    });
    expect(problem).toBeNull();
    expect(view.result.current.grid.asking).toBe(false);
    expect(steps).toHaveLength(before + 1);
    expect(built()).toHaveLength(6);
    const picked = view.result.current.building!.picked;
    expect(picked.slice(0, 2)).toEqual([first, second]);
    expect(picked).toHaveLength(6);
    expect(track).toHaveBeenCalledWith('Pdf', 'Duplicated', 'FieldGrid');
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] built-fields-copied across=1 down=3 count=4 page=1',
    );
  });

  it('refuses a grid that leaves the page, or a form out of range, keeping the dialog', () => {
    const { view, run, built } = twoSelected();
    run('create-field-copies');
    let problem: unknown;
    act(() => {
      problem = view.result.current.grid.make({
        across: '4',
        down: '1',
        gapAcross: '2',
        gapDown: '2',
      });
    });
    expect(problem).toEqual({ field: null, words: PdfFieldGridCopy.refused['off-page'] });
    expect(debugLog).toHaveBeenCalledWith('[pdf] field-refused reason=off-page');
    act(() => {
      problem = view.result.current.grid.make({
        across: '0',
        down: '1',
        gapAcross: '2',
        gapDown: '2',
      });
    });
    expect(problem).toMatchObject({ field: 'across' });
    expect(built()).toHaveLength(2);
    expect(view.result.current.grid.asking).toBe(true);
    act(() => view.result.current.grid.cancel());
    expect(view.result.current.grid.asking).toBe(false);
  });

  it('offers Duplicate only while fields are selected', () => {
    const { view, run, make } = setUp();
    run(INSERT_FIELD.text);
    make();
    expect(view.result.current.actions['duplicate']).toBeDefined();
    act(() => view.result.current.building!.onSelect(null));
    expect(view.result.current.actions['duplicate']).toBeUndefined();
    expect(view.result.current.actions['create-field-copies']).toBeUndefined();
  });

  it('hears no align key with nothing selected, leaving L to the tools', () => {
    const { view, run, make, press } = setUp();
    run(INSERT_FIELD.text);
    make();
    act(() => view.result.current.building!.onSelect(null));
    expect(press('l')).toBe(false);
  });

  it('selects by a press and forgets a selection deleted by another', () => {
    const { doc, view, run, make } = setUp();
    run(INSERT_FIELD.text);
    make();
    const [id] = [...PdfLiveChanges.builtFields(doc).keys()];
    act(() => view.result.current.building!.onSelect(null));
    expect(view.result.current.building?.selected).toBeNull();
    act(() => view.result.current.building!.onSelect(id!));
    expect(view.result.current.building?.selected).toBe(id);
    act(() => doc.getMap('fields').delete(id!));
    expect(view.result.current.building?.selected).toBeNull();
    expect(view.result.current.building?.built.size).toBe(0);
  });

  it('works without an undo, as a session whose undo is not ready', () => {
    const { run, make, built } = setUp({ undo: false });
    run(INSERT_FIELD.text);
    make();
    expect(built()).toHaveLength(1);
  });
});

describe('the field tools’ keys and the toolbar’s Field', () => {
  it('takes the tool Field shows with F, the next with ⇧F, and puts it down with Escape', () => {
    const { view, press } = setUp();
    expect(press('f')).toBe(true);
    expect(view.result.current.building?.tool).toBe('text');
    expect(press('F', true)).toBe(true);
    expect(view.result.current.building?.tool).toBe('date');
    expect(press('Escape')).toBe(true);
    expect(view.result.current.building).toMatchObject({ tool: null });
    // No tool in hand: Escape is another's.
    expect(press('Escape')).toBe(false);
  });

  it('shows the last tool taken, named for it, and puts it down pressed again', () => {
    const { view, run } = setUp();
    run(INSERT_FIELD.picture);
    expect(view.result.current.actions[FIELD_TOOLS]).toMatchObject({
      checked: true,
      label: 'Field: Picture field',
    });
    run(FIELD_TOOLS);
    expect(view.result.current.building).toMatchObject({ tool: null });
    run(FIELD_TOOLS);
    expect(view.result.current.building?.tool).toBe('picture');
    expect(view.result.current.choices[FIELD_TOOLS]?.read()).toBe(INSERT_FIELD.picture);
  });

  it('hears no key outside Editing, nor with a modifier', () => {
    const { view, press } = setUp({ offered: false });
    expect(press('f')).toBe(false);
    view.rerender({ offered: true, fileNames: [] });
    let taken = true;
    act(() => {
      taken = view.result.current.onKey({
        key: 'f',
        shiftKey: false,
        ctrlKey: false,
        metaKey: true,
        altKey: false,
        preventDefault: () => {},
      } as KeyboardEvent<HTMLElement>);
    });
    expect(taken).toBe(false);
  });
});
