// @vitest-environment jsdom
// building-fields.md "Properties": Format > Field properties, or a double-click on a field built here, opens the side
// panel Field on the selected field built here; General's name (refused, asked to join, value kept), tooltip,
// visibility, read-only and required, each one undo step, the field's own reaching every box built with its name.
import { act, renderHook } from '@testing-library/react';
import { useState, type KeyboardEvent } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FieldValue,
  formulaAbsentCopy,
  PageName,
  PdfCertifiedChanges,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  FileFieldBehaviours,
  PDF_PASTE_OFFSET_PT,
  FileFieldLooks,
  FileFieldOptions,
  type FieldScripts,
  type FileFieldLookKeys,
  type FileFieldOptionKeys,
  type BuiltField,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { pageField } from '@/lib/testing/page-field';
import { NAME_MALFORMED_COPY } from './pdf-field-naming';
import { CHOICES_COPY } from './pdf-field-choices';
import { ON_VALUE_COPY } from './pdf-field-on-value';
import { DUPLICATE, FIELD_PROPERTIES, PREPARE_FIELDS } from './pdf-menus';
import { usePdfFieldBuilding, type PdfFieldBuildingLive } from './usePdfFieldBuilding';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

afterEach(() => vi.clearAllMocks());

const PAGE = PageName.ofObject(4);
const box = (name: string, type: BuiltField['type'] = 'text', top = 722): BuiltField =>
  ({ type, name, page: PAGE, rect: [72, top - 22, 216, top], added: 1 }) as BuiltField;

function setUp(fields: Record<string, BuiltField>, fileNames: readonly string[] = []) {
  const doc = PdfLiveChanges.load();
  PdfChangeset.apply(
    doc,
    Object.entries(fields).map(([id, field]) => PdfChange.builtField(id, field)),
  );
  const steps: string[] = [];
  const live: PdfFieldBuildingLive = {
    doc,
    pages: [{ name: PAGE }],
    undo: {
      step: (place, act) => {
        steps.push(place.page);
        return act();
      },
    },
  };
  const fileFields = [fileNames.map((name) => pageField({ name, rect: [300, 0, 400, 20] }))];
  const view = renderHook(() => {
    const [on, setOn] = useState(false);
    return usePdfFieldBuilding({ live, offered: true, on, setOn, fileFields });
  });
  act(() => view.result.current.actions[PREPARE_FIELDS]!.run());
  const select = (id: string) => act(() => view.result.current.building!.onSelect(id));
  const props = () => view.result.current.properties;
  const entry = (id: string) => PdfLiveChanges.builtFields(doc).get(id);
  return { doc, view, select, props, entry, steps };
}

describe('the Field panel', () => {
  it('is opened and closed by Format > Field properties while fields are built', () => {
    const { view, props } = setUp({ 'n:a': box('Text 1') });
    expect(props().open).toBe(false);
    act(() => view.result.current.actions[FIELD_PROPERTIES]!.run());
    expect(props().open).toBe(true);
    expect(view.result.current.actions[FIELD_PROPERTIES]!.checked).toBe(true);
    expect(track).toHaveBeenCalledWith('UI', 'Opened', 'PdfDocumentPanelFieldProperties');
    expect(props().field).toBeNull();
    act(() => view.result.current.actions[FIELD_PROPERTIES]!.run());
    expect(props().open).toBe(false);
    act(() => view.result.current.actions[FIELD_PROPERTIES]!.run());
    act(() => view.result.current.actions[PREPARE_FIELDS]!.run());
    expect(props().open).toBe(false);
    expect(view.result.current.actions[FIELD_PROPERTIES]).toBeUndefined();
  });

  it('opens on a field built by a double-click, selecting it, and follows the selection', () => {
    const { view, props, select } = setUp({
      'n:a': box('Text 1'),
      'n:b': box('Agree', 'tick-box'),
    });
    act(() => view.result.current.building!.onOpen('n:b'));
    expect(props().open).toBe(true);
    expect(props().focusNonce).toBe(1);
    expect(view.result.current.building!.selected).toBe('n:b');
    expect(props().field).toMatchObject({
      id: 'n:b',
      general: { tooltip: '', visibility: 'visible', readOnly: false, required: false },
      types: ['tick-box', 'radio'],
      shownTwice: false,
    });
    select('n:a');
    expect(props().field?.field.name).toBe('Text 1');
    act(() => props().close());
    expect(props().open).toBe(false);
  });
});

describe('a built field’s name', () => {
  it('is renamed in one step, its value moved with it', () => {
    const { doc, select, props, entry, steps } = setUp({ 'n:a': box('Text 1') });
    PdfChange.apply(
      doc,
      PdfChange.fill(FieldValue.parse({ field: 'Text 1', value: 'Ada', by: 'Ada', at: 1 })!),
    );
    select('n:a');
    act(() => props().setName('applicant.name'));
    expect(entry('n:a')?.name).toBe('applicant.name');
    expect(steps).toEqual([PAGE]);
    expect(PdfLiveChanges.fieldValues(doc).map(({ field, value }) => [field, value])).toEqual([
      ['applicant.name', 'Ada'],
    ]);
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] built-field-changed tab=general property=name page=1',
    );
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'FieldProperty.General');
  });

  it('leaves a value where another field holds the old name, or the new one holds a value', () => {
    const { doc, select, props } = setUp({
      'n:a': box('Text 1'),
      'n:b': box('Text 1', 'text', 600),
    });
    const fill = (field: string, value: string) =>
      PdfChange.apply(doc, PdfChange.fill(FieldValue.parse({ field, value, by: 'Ada', at: 1 })!));
    fill('Text 1', 'Ada');
    fill('Free', 'Grace');
    select('n:a');
    act(() => props().setName('Moved'));
    act(() => props().setName('Free'));
    expect(PdfLiveChanges.fieldValues(doc).map(({ field }) => field)).toEqual(['Free', 'Text 1']);
  });

  it('is refused malformed or another type’s, writing nothing, the refusal the field’s alone', () => {
    const { select, props, entry, steps } = setUp(
      { 'n:a': box('Text 1'), 'n:b': box('Agree', 'tick-box') },
      ['Total'],
    );
    select('n:a');
    act(() => props().setName('a..b'));
    expect(props().refused).toBe(NAME_MALFORMED_COPY);
    act(() => props().setName('Agree'));
    expect(props().refused).toBe('‘Agree’ is already a tick box. Choose another name.');
    expect(debugLog).toHaveBeenCalledWith('[pdf] field-refused reason=name');
    expect(entry('n:a')?.name).toBe('Text 1');
    expect(steps).toEqual([]);
    select('n:b');
    expect(props().refused).toBeNull();
    select('n:a');
    act(() => props().setName('Text 1'));
    expect(props().refused).toBeNull();
  });

  it('asks before joining a field of its type, and takes that field’s own properties on joining', () => {
    const { select, props, entry } = setUp({
      'n:a': box('Text 1'),
      'n:b': {
        ...box('Name', 'text', 600),
        tooltip: 'Your name',
        required: true,
        visibility: 'hidden',
      },
    });
    select('n:a');
    act(() => props().setName('Name'));
    expect(props().asking).toBe('Name');
    expect(entry('n:a')?.name).toBe('Text 1');
    act(() => props().join());
    expect(entry('n:a')).toMatchObject({ name: 'Name', tooltip: 'Your name', required: true });
    expect(entry('n:a')?.visibility).toBeUndefined();
    expect(props().asking).toBeNull();
    expect(debugLog).toHaveBeenCalledWith('[pdf] built-field-joined page=1');
  });

  it('puts the name back with Keep apart', () => {
    const { select, props, entry } = setUp({ 'n:a': box('Text 1') }, ['applicant']);
    select('n:a');
    act(() => props().setName('applicant'));
    expect(props().asking).toBe('applicant');
    const nonce = props().nameNonce;
    act(() => props().keepApart());
    expect(props().asking).toBeNull();
    expect(props().nameNonce).toBe(nonce + 1);
    act(() => props().join());
    expect(entry('n:a')?.name).toBe('Text 1');
  });
});

describe('a built field’s type and lock', () => {
  it('changes type within its family once asked, keeping what it carries, one undo step', () => {
    const { select, props, entry, steps } = setUp({
      'n:a': { ...box('Colour', 'list'), options: ['Red', 'Blue'], tooltip: 'Pick' } as BuiltField,
    });
    select('n:a');
    act(() => props().setType('dropdown'));
    expect(props().askingType).toBe('dropdown');
    expect(entry('n:a')?.type).toBe('list');
    act(() => props().keepType());
    expect(props().askingType).toBeNull();
    act(() => props().setType('dropdown'));
    act(() => props().changeType());
    expect(entry('n:a')).toMatchObject({
      type: 'dropdown',
      options: ['Red', 'Blue'],
      tooltip: 'Pick',
    });
    expect(steps).toEqual([PAGE]);
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] built-field-changed tab=general property=type page=1',
    );
    act(() => props().changeType());
    expect(steps).toHaveLength(1);
  });

  it('offers only the types that hold the value filled, as values change', () => {
    const { doc, select, props } = setUp({ 'n:a': box('Name') });
    select('n:a');
    expect(props().field?.types).toEqual(['text', 'date', 'dropdown', 'list']);
    act(() => {
      PdfChange.apply(
        doc,
        PdfChange.fill(FieldValue.parse({ field: 'Name', value: 'Ada', by: 'Ada', at: 1 })!),
      );
    });
    expect(props().field?.types).toEqual(['text', 'date']);
    act(() => props().setType('list'));
    expect(props().askingType).toBeNull();
  });

  it('keeps the type of a field shown in two places', () => {
    const { select, props } = setUp({ 'n:a': box('Name'), 'n:b': box('Name', 'text', 600) });
    select('n:a');
    expect(props().field?.shownTwice).toBe(true);
    act(() => props().setType('date'));
    expect(props().askingType).toBeNull();
  });

  it('locks a field, refusing its other properties until unlocked', () => {
    const { select, props, entry } = setUp({ 'n:a': box('Name') });
    select('n:a');
    act(() => props().setProperties({ locked: true }));
    expect(entry('n:a')?.locked).toBe(true);
    act(() => props().setProperties({ required: true }));
    act(() => props().setName('Other'));
    expect(entry('n:a')).toEqual({ ...box('Name'), locked: true });
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] built-field-failed page=1 reason=pdf_field_locked',
    );
    act(() => props().setProperties({ locked: false }));
    expect(entry('n:a')?.locked).toBeUndefined();
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] built-field-changed tab=general property=locked page=1',
    );
  });
});

describe('a built field’s General properties', () => {
  it('sets the field’s own on every box built with its name, and visibility on its own box', () => {
    const { select, props, entry, steps } = setUp({
      'n:a': box('Name'),
      'n:b': box('Name', 'text', 600),
      'n:c': box('Name', 'date', 500),
    });
    select('n:a');
    act(() => props().setProperties({ tooltip: 'Your name', required: true }));
    expect(entry('n:b')).toMatchObject({ tooltip: 'Your name', required: true });
    expect(entry('n:c')?.tooltip).toBeUndefined();
    act(() => props().setProperties({ visibility: 'print-only' }));
    expect(entry('n:a')?.visibility).toBe('print-only');
    expect(entry('n:b')?.visibility).toBeUndefined();
    act(() => props().setProperties({ readOnly: true }));
    act(() => props().setProperties({ readOnly: false, tooltip: '' }));
    expect(entry('n:a')?.readOnly).toBeUndefined();
    expect(entry('n:b')?.tooltip).toBeUndefined();
    expect(steps).toHaveLength(4);
    for (const property of ['tooltip', 'required', 'visibility', 'read-only'])
      expect(debugLog).toHaveBeenCalledWith(
        `[pdf] built-field-changed tab=general property=${property} page=1`,
      );
  });

  // building-fields.md "In the file": a certification refuses a field built, its properties too.
  it('changes nothing a certification refuses', () => {
    const { doc, select, props, entry } = setUp({ 'n:a': box('Name') });
    PdfCertifiedChanges.hold(doc, 'fields-and-marks');
    select('n:a');
    act(() => props().setName('Other'));
    act(() => props().setProperties({ required: true }));
    expect(entry('n:a')).toEqual(box('Name'));
    expect(debugLog).toHaveBeenCalledWith('[pdf] built-field-failed page=1 reason=pdf_certified');
    expect(track).not.toHaveBeenCalledWith('Pdf', 'Changed', 'FieldProperty.General');
  });

  // A key in the panel is the panel's: Delete or ⌫ on its checks never deletes the field.
  it('leaves the field selected when Delete is pressed in the side panel', () => {
    const { view, select, entry } = setUp({ 'n:a': box('Name') });
    select('n:a');
    const aside = document.createElement('aside');
    aside.dataset.region = 'right';
    const check = aside.appendChild(document.createElement('input'));
    const key = (target: EventTarget) =>
      ({
        key: 'Delete',
        shiftKey: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        target,
        preventDefault: () => {},
      }) as unknown as KeyboardEvent<HTMLElement>;
    act(() => {
      expect(view.result.current.onKey(key(check))).toBe(false);
    });
    expect(entry('n:a')).toBeDefined();
    act(() => {
      expect(view.result.current.onKey(key(document.body))).toBe(true);
    });
    expect(entry('n:a')).toBeUndefined();
  });

  // building-fields.md "Properties": Look, the field's own, reaching every box built with its name.
  it('changes the look on every box built with its name, as Look', () => {
    const { select, props, entry } = setUp({ 'n:a': box('Name'), 'n:b': box('Name', 'text', 600) });
    select('n:a');
    act(() => props().setProperties({ fill: '#ffeecc', fontSize: 0 }));
    expect(entry('n:b')).toMatchObject({ fill: '#ffeecc', fontSize: 0 });
    expect(props().field?.look).toMatchObject({ fill: '#ffeecc', fontSize: 0, border: '#999999' });
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] built-field-changed tab=look property=fill page=1',
    );
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] built-field-changed tab=look property=font-size page=1',
    );
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'FieldProperty.Look');
  });

  it('changes the border style and the font on every box, each logged by its name', () => {
    const { select, props, entry } = setUp({ 'n:a': box('Name'), 'n:b': box('Name', 'text', 600) });
    select('n:a');
    act(() => props().setProperties({ borderStyle: 'dashed', font: 'Courier' }));
    expect(entry('n:b')).toMatchObject({ borderStyle: 'dashed', font: 'Courier' });
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] built-field-changed tab=look property=border-style page=1',
    );
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] built-field-changed tab=look property=font page=1',
    );
    act(() => props().setProperties({ font: 'Helvetica' }));
    expect(entry('n:a')).not.toHaveProperty('font');
  });

  it('changes a text field’s options on every box, as Options, each logged by its name', () => {
    const { select, props, entry } = setUp({ 'n:a': box('Name'), 'n:b': box('Name', 'text', 600) });
    select('n:a');
    act(() => props().setProperties({ alignment: 'right', limit: 6, comb: true, scrolls: false }));
    expect(entry('n:b')).toMatchObject({
      alignment: 'right',
      limit: 6,
      comb: true,
      scrolls: false,
    });
    expect(props().field?.options).toMatchObject({ alignment: 'right', limit: 6, comb: true });
    for (const name of ['alignment', 'limit', 'comb', 'scrolling'])
      expect(debugLog).toHaveBeenCalledWith(
        `[pdf] built-field-changed tab=options property=${name} page=1`,
      );
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'FieldProperty.Options');
  });

  it('chooses one radio button of a group by default, and ticks a tick box by default in every place', () => {
    const radio = (option: string, top: number) =>
      ({ ...box('Pay', 'radio', top), option }) as BuiltField;
    const tick = (top: number) =>
      ({ ...box('Agree', 'tick-box', top), option: 'Yes' }) as BuiltField;
    const { select, props, entry } = setUp({
      'n:a': radio('Card', 722),
      'n:b': { ...radio('Cash', 690), ticked: true },
      'n:c': tick(600),
      'n:d': tick(560),
    });
    select('n:a');
    act(() => props().setProperties({ ticked: true, glyph: 'star' }));
    expect(entry('n:a')).toMatchObject({ ticked: true, glyph: 'star' });
    expect(entry('n:b')).toMatchObject({ glyph: 'star' });
    expect(entry('n:b')).not.toHaveProperty('ticked');
    select('n:c');
    act(() => props().setProperties({ ticked: true }));
    expect(entry('n:d')).toMatchObject({ ticked: true });
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] built-field-changed tab=options property=ticked page=1',
    );
  });

  it('takes an on value typed, refusing Off, and moves a value filled with it', () => {
    const { select, props, entry, doc } = setUp({
      'n:a': { ...box('Agree', 'tick-box'), option: 'Yes' } as BuiltField,
    });
    PdfChange.apply(
      doc,
      PdfChange.fill(FieldValue.parse({ field: 'Agree', value: 'Yes', by: 'Ada', at: 1 })!),
    );
    select('n:a');
    act(() => props().setOnValue('Off'));
    expect(props().onValueRefused).toBe(ON_VALUE_COPY);
    expect(debugLog).toHaveBeenCalledWith('[pdf] field-refused reason=on-value');
    act(() => props().setOnValue('Sure'));
    expect(props().onValueRefused).toBeNull();
    expect(entry('n:a')).toMatchObject({ option: 'Sure' });
    expect(PdfLiveChanges.fieldValues(doc)).toEqual([
      expect.objectContaining({ field: 'Agree', value: 'Sure' }),
    ]);
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] built-field-changed tab=options property=on-value page=1',
    );
  });

  it('writes a dropdown’s options and default, refusing a name twice', () => {
    const { select, props, entry } = setUp({
      'n:a': { ...box('Fruit', 'dropdown'), options: ['Pear'] } as BuiltField,
    });
    select('n:a');
    act(() =>
      props().setChoices(
        [
          { text: 'Pear', value: 'Pear' },
          { text: 'Pear', value: 'P' },
        ],
        '',
      ),
    );
    expect(props().choicesRefused).toBe(CHOICES_COPY);
    expect(debugLog).toHaveBeenCalledWith('[pdf] field-refused reason=choices');
    act(() =>
      props().setChoices(
        [
          { text: 'Pear', value: 'Pear' },
          { text: 'Fig', value: 'F' },
        ],
        'Fig',
      ),
    );
    expect(props().choicesRefused).toBeNull();
    expect(entry('n:a')).toMatchObject({
      options: ['Pear', 'Fig'],
      optionValues: ['', 'F'],
      defaultOption: 'Fig',
    });
    for (const name of ['choices', 'default-option'])
      expect(debugLog).toHaveBeenCalledWith(
        `[pdf] built-field-changed tab=options property=${name} page=1`,
      );
  });

  it('sets a button’s action, a page or a reset, and its label', () => {
    const { select, props, entry } = setUp({
      'n:a': { ...box('Go', 'button'), action: 'reset' } as BuiltField,
    });
    select('n:a');
    expect(props().pages).toEqual([PAGE]);
    act(() => props().setAction({ page: PAGE }));
    expect(entry('n:a')).toMatchObject({ action: { page: PAGE } });
    act(() => props().setAction({ page: PAGE }));
    act(() => props().setProperties({ label: 'Next' }));
    expect(entry('n:a')).toMatchObject({ label: 'Next' });
    for (const name of ['action', 'label'])
      expect(debugLog).toHaveBeenCalledWith(
        `[pdf] built-field-changed tab=options property=${name} page=1`,
      );
    // The same page again changes nothing.
    expect(
      vi.mocked(debugLog).mock.calls.filter(([line]) => String(line).includes('property=action')),
    ).toHaveLength(1);
  });

  it('sets a text field’s Format and a date field’s pattern on every box, as Format', () => {
    const { select, props, entry } = setUp({
      'n:a': box('Price'),
      'n:b': box('Price', 'text', 600),
      'n:c': box('When', 'date', 500),
    });
    select('n:a');
    act(() => props().setFormat({ kind: 'percent', decimals: 1, separator: 0 }));
    expect(entry('n:b')).toMatchObject({ format: { kind: 'percent', decimals: 1 } });
    act(() => props().setFormat({ kind: 'percent', decimals: 1, separator: 0 }));
    act(() => props().setFormat(null));
    expect(entry('n:a')).not.toHaveProperty('format');
    select('n:c');
    act(() => props().setDatePattern('dd/mm/yyyy'));
    expect(entry('n:c')).toMatchObject({ datePattern: 'dd/mm/yyyy' });
    act(() => props().setDatePattern('yyyy-mm-dd'));
    expect(entry('n:c')).not.toHaveProperty('datePattern');
    expect(
      vi
        .mocked(debugLog)
        .mock.calls.filter(([line]) => String(line).includes('tab=format property=format')),
    ).toHaveLength(2);
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] built-field-changed tab=format property=date-pattern page=1',
    );
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'FieldProperty.Format');
  });

  it('takes a formula naming the document’s fields, refusing an absent one, and a range', () => {
    const { select, props, entry } = setUp(
      { 'n:a': box('Total'), 'n:b': box('Qty', 'text', 600), 'n:c': box('Agree', 'tick-box', 500) },
      ['Price'],
    );
    select('n:a');
    expect(props().textFields).toEqual(['Price', 'Qty']);
    act(() => props().setFormula('Price * Qtty'));
    expect(props().formulaRefused).toBe(formulaAbsentCopy('Qtty'));
    expect(debugLog).toHaveBeenCalledWith('[pdf] field-refused reason=formula');
    act(() => props().setFormula(' Price * Qty '));
    expect(props().formulaRefused).toBeNull();
    expect(entry('n:a')).toMatchObject({
      calculation: { kind: 'formula', formula: 'Price * Qty' },
    });
    act(() => props().setRange({ least: 0, most: null }));
    expect(entry('n:a')).toMatchObject({ range: { least: 0, most: null } });
    act(() => props().setCalculation(null));
    expect(entry('n:a')).not.toHaveProperty('calculation');
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] built-field-changed tab=calculate property=calculation page=1',
    );
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] built-field-changed tab=validate property=range page=1',
    );
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'FieldProperty.Calculate');
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'FieldProperty.Validate');
  });

  it('takes the look of the field a box joins', () => {
    const { select, props, entry } = setUp({
      'n:a': box('Text 1'),
      'n:b': { ...box('Name', 'text', 600), border: 'none', rotation: 90 },
    });
    select('n:a');
    act(() => props().setName('Name'));
    act(() => props().join());
    expect(entry('n:a')).toMatchObject({ name: 'Name', border: 'none', rotation: 90 });
  });

  it('writes nothing where nothing changes, or none is selected', () => {
    const { select, props, steps } = setUp({ 'n:a': box('Name') });
    act(() => props().setProperties({ required: true }));
    act(() => props().setName('Other'));
    select('n:a');
    act(() => props().setProperties({ required: false, visibility: 'visible' }));
    expect(steps).toEqual([]);
  });
});

// building-fields.md "A field of the file": selected and shown as one built here, its name and type its own; its
// General written as whole values on its place's entry, the field's own on every place of its name.
describe('a field of the file', () => {
  // building-fields.md "A field of the file": Look, read from the file first.
  const read = (
    type: Parameters<typeof FileFieldOptions.read>[0],
    look: FileFieldLookKeys,
    keys: FileFieldOptionKeys = {},
    held: Partial<FieldScripts> = {},
  ) => {
    const { look: drawn, theFiles } = FileFieldLooks.read(look);
    const options = FileFieldOptions.read(type, keys);
    const scripts = FileFieldBehaviours.read({
      keystroke: '',
      format: '',
      validate: '',
      calculate: '',
      ...held,
    });
    return {
      look: drawn,
      options: options.options,
      choices: options.choices,
      scripts,
      theFiles: { ...theFiles, ...options.theFiles, ...scripts.theFiles },
    };
  };
  const PRICE = {
    format: 'AFNumber_Format(2, 0, 0, 0, "", true);',
    keystroke: 'if (event.willCommit) app.alert(1);',
    calculate: 'AFSimple_Calculate("SUM", new Array("Qty", "Gone"));',
  };
  const LOOKS = new Map([
    ['o:7', read('radio', { bc: [0], da: '/Helv 10 Tf 0 g' }, { onState: 'S' })],
    ['o:8', read('radio', { bc: [0], da: '/Helv 10 Tf 0 g' }, { onState: 'L', dv: 'L' })],
    ['o:9', read('text', { bc: [1, 0, 0], da: '/F1 10.5 Tf 0 g', baseFont: 'Calibri' }, { q: 1 })],
    ['o:13', read('dropdown', {}, { opt: [['nl', 'Netherlands']] })],
    ['o:14', read('button', {})],
    ['o:15', read('text', {}, {}, PRICE)],
    ['o:16', read('text', {}, {}, PRICE)],
    ['o:17', read('text', {}, {}, { format: 'AFDate_FormatEx("mmm d, yyyy");' })],
    ['o:18', read('text', {}, {}, { format: 'AFPercent_Format(2, 0, true);' })],
  ]);

  function withFile() {
    const doc = PdfLiveChanges.load();
    const live: PdfFieldBuildingLive = {
      doc,
      pages: [{ name: PAGE }],
      undo: { step: (_, act) => act() },
    };
    const fileFields = [
      [
        pageField({ id: 'o:7', name: 'Size', type: 'radio', onValue: 'S', label: 'Pick one' }),
        pageField({ id: 'o:8', name: 'Size', type: 'radio', onValue: 'L', label: 'Pick one' }),
        pageField({ id: 'o:9', name: 'Note', required: true, rect: [0, 40, 100, 60] }),
        pageField({ id: 'o:13', name: 'Country', type: 'dropdown', rect: [0, 120, 100, 140] }),
        pageField({ id: 'o:14', name: 'Reset', type: 'button', rect: [0, 160, 100, 180] }),
        pageField({ id: null, name: 'Unnamed', rect: [0, 80, 100, 100] }),
        pageField({ id: 'o:15', name: 'Price', rect: [0, 200, 100, 220] }),
        pageField({ id: 'o:16', name: 'Price', rect: [0, 240, 100, 260] }),
        pageField({ id: 'o:17', name: 'When', rect: [0, 280, 100, 300] }),
        pageField({ id: 'o:18', name: 'Share', rect: [0, 320, 100, 340] }),
        pageField({ id: 'o:19', name: 'Qty', rect: [0, 360, 100, 380] }),
      ],
    ];
    const view = renderHook(() => {
      const [on, setOn] = useState(false);
      return usePdfFieldBuilding({
        live,
        offered: true,
        on,
        setOn,
        fileFields,
        fileProperties: LOOKS,
      });
    });
    act(() => view.result.current.actions[PREPARE_FIELDS]!.run());
    return { doc, view, props: () => view.result.current.properties };
  }

  it('is selected and opened by its place, its General read from the file', () => {
    const { view, props } = withFile();
    act(() => view.result.current.building!.onOpen('o:9'));
    expect(props().open).toBe(true);
    expect(props().field).toMatchObject({
      id: 'o:9',
      ofFile: true,
      types: ['text'],
      shownTwice: false,
      field: { name: 'Note', type: 'text', page: PAGE },
      general: { tooltip: '', visibility: 'visible', readOnly: false, required: true },
    });
  });

  it('keeps its name and type', () => {
    const { doc, view, props } = withFile();
    act(() => view.result.current.building!.onSelect('o:9'));
    act(() => props().setName('Other'));
    act(() => props().setType('date'));
    expect(PdfLiveChanges.fileFieldChanges(doc).size).toBe(0);
    expect(props().askingType).toBeNull();
  });

  it('writes a change as a whole value, the field’s own on every place of its name', () => {
    const { doc, view, props } = withFile();
    act(() => view.result.current.building!.onSelect('o:7'));
    act(() => props().setProperties({ tooltip: '', visibility: 'hidden' }));
    expect(PdfLiveChanges.fileFieldChanges(doc)).toEqual(
      new Map([
        ['o:7', { tooltip: '', visibility: 'hidden' }],
        ['o:8', { tooltip: '' }],
      ]),
    );
    expect(props().field?.general).toMatchObject({ tooltip: '', visibility: 'hidden' });
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] built-field-changed tab=general property=tooltip page=1',
    );
    act(() => props().setProperties({ readOnly: true }));
    expect(PdfLiveChanges.fileFieldChanges(doc).get('o:8')).toEqual({
      tooltip: '',
      readOnly: true,
    });
  });

  it('shows its look as the file has it, what the panel does not offer kept apart', () => {
    const { view, props } = withFile();
    act(() => view.result.current.building!.onSelect('o:9'));
    expect(props().field?.look).toMatchObject({
      border: '#ff0000',
      fontSize: 10,
      font: 'Helvetica',
    });
    expect(props().field?.theFiles).toEqual({ font: 'Calibri', fontSize: '10.5 pt' });
  });

  it('writes its look on every place of its name, as the field’s own, never another type’s Options', () => {
    // "The look is the field's: a change is written to every place's entry, as the tooltip is."
    const { doc, view, props } = withFile();
    act(() => view.result.current.building!.onSelect('o:7'));
    act(() => props().setProperties({ fill: '#ffff00', border: '#000000', alignment: 'right' }));
    expect(PdfLiveChanges.fileFieldChanges(doc)).toEqual(
      new Map([
        ['o:7', { fill: '#ffff00' }],
        ['o:8', { fill: '#ffff00' }],
      ]),
    );
    expect(props().field?.look.fill).toBe('#ffff00');
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] built-field-changed tab=look property=fill page=1',
    );
  });

  it('takes the panel’s nearest choice over what the file has, though it shows as that choice', () => {
    // "kept as the file has it until another is chosen": choosing 10 pt over 10.5 pt writes 10.
    const { doc, view, props } = withFile();
    act(() => view.result.current.building!.onSelect('o:9'));
    act(() => props().setProperties({ fontSize: 10 }));
    expect(PdfLiveChanges.fileFieldChanges(doc).get('o:9')).toEqual({ fontSize: 10 });
    expect(props().field?.theFiles).toEqual({ font: 'Calibri' });
  });

  it('reads its Options as the file has them, and writes them on every place of its name', () => {
    // building-fields.md "A field of the file": Options, read from the file first; the field's, as the look is.
    const { doc, view, props } = withFile();
    act(() => view.result.current.building!.onSelect('o:9'));
    expect(props().field?.options.alignment).toBe('centre');
    act(() => props().setProperties({ alignment: 'right', limit: 5 }));
    expect(PdfLiveChanges.fileFieldChanges(doc).get('o:9')).toEqual({
      alignment: 'right',
      limit: 5,
    });
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] built-field-changed tab=options property=alignment page=1',
    );
    act(() => view.result.current.building!.onSelect('o:7'));
    act(() => props().setProperties({ glyph: 'star' }));
    expect(PdfLiveChanges.fileFieldChanges(doc).get('o:8')).toEqual({ glyph: 'star' });
  });

  // building-fields.md "A field of the file": Format, Validate and Calculate, and its custom scripts.
  it('reads its Format and Calculate from its scripts, a custom script kept by its tab', () => {
    const { view, props } = withFile();
    act(() => view.result.current.building!.onSelect('o:15'));
    expect(props().field?.field).toMatchObject({
      type: 'text',
      format: { kind: 'number', decimals: 2 },
      calculation: { kind: 'simple', fn: 'SUM', fields: ['Qty', 'Gone'] },
    });
    expect(props().field?.custom).toEqual({ format: [PRICE.keystroke] });
    act(() => view.result.current.building!.onSelect('o:17'));
    expect(props().field?.field.type).toBe('date');
    expect(props().field?.theFiles).toEqual({ datePattern: 'mmm d, yyyy' });
    expect(props().field?.custom).toEqual({});
  });

  it('removes a custom script from every place, the tab then None, logged and counted', () => {
    // "Remove script takes the tab's scripts away in one step of undo ... every place of it loses it".
    const { doc, view, props } = withFile();
    act(() => view.result.current.building!.onSelect('o:15'));
    act(() => props().removeScript('format'));
    expect(PdfLiveChanges.fileFieldChanges(doc)).toEqual(
      new Map([
        ['o:15', { format: null }],
        ['o:16', { format: null }],
      ]),
    );
    expect(props().field?.custom).toEqual({});
    expect(props().field?.field).not.toHaveProperty('format');
    expect(debugLog).toHaveBeenCalledWith('[pdf] field-script-removed tab=format page=1');
    expect(track).toHaveBeenCalledWith('Pdf', 'Removed', 'FieldScript');
  });

  it('writes a Format, Validate and Calculate on every place, refusing a formula that does not read', () => {
    const { doc, view, props } = withFile();
    act(() => view.result.current.building!.onSelect('o:15'));
    // What it shows already writes nothing.
    act(() =>
      props().setFormat({
        kind: 'number',
        decimals: 2,
        separator: 0,
        negatives: 0,
        currency: '',
        currencyFirst: true,
      }),
    );
    expect(PdfLiveChanges.fileFieldChanges(doc).size).toBe(0);
    act(() => props().setRange({ least: 0, most: 10 }));
    act(() => props().setFormula('Qty +'));
    expect(props().formulaRefused).not.toBeNull();
    act(() => props().setFormula('Qty * 2'));
    expect(props().formulaRefused).toBeNull();
    expect(PdfLiveChanges.fileFieldChanges(doc).get('o:16')).toEqual({
      range: { least: 0, most: 10 },
      calculation: { kind: 'formula', formula: 'Qty * 2' },
    });
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] built-field-changed tab=calculate property=calculation page=1',
    );
    act(() => props().setCalculation(null));
    expect(PdfLiveChanges.fileFieldChanges(doc).get('o:15')?.calculation).toBeNull();
  });

  it('writes over a format kept as the file’s, even None, and a date’s pattern offered alone', () => {
    // "kept as the file has it until another is chosen".
    const { doc, view, props } = withFile();
    act(() => view.result.current.building!.onSelect('o:18'));
    expect(props().field?.theFiles).toEqual({ format: 'Percentage' });
    act(() => props().setFormat(null));
    expect(PdfLiveChanges.fileFieldChanges(doc).get('o:18')).toEqual({ format: null });
    expect(props().field?.theFiles).toEqual({});
    act(() => view.result.current.building!.onSelect('o:17'));
    act(() => props().setDatePattern('mmm d, yyyy' as never));
    expect(PdfLiveChanges.fileFieldChanges(doc).has('o:17')).toBe(false);
    act(() => props().setDatePattern('dd/mm/yyyy'));
    expect(PdfLiveChanges.fileFieldChanges(doc).get('o:17')).toEqual({ datePattern: 'dd/mm/yyyy' });
    expect(props().field?.theFiles).toEqual({});
  });

  it('chooses one radio button of its group by default, taking the other off', () => {
    // "a radio button chosen so taking the others of its group off in the same step".
    const { doc, view, props } = withFile();
    act(() => view.result.current.building!.onSelect('o:7'));
    act(() => props().setProperties({ ticked: true }));
    expect(PdfLiveChanges.fileFieldChanges(doc)).toEqual(
      new Map([
        ['o:7', { ticked: true }],
        ['o:8', { ticked: false }],
      ]),
    );
  });

  it('writes a dropdown’s options whole with its default, refusing a name twice', () => {
    const { doc, view, props } = withFile();
    act(() => view.result.current.building!.onSelect('o:13'));
    expect(props().field?.field).toMatchObject({ options: ['Netherlands'], optionValues: ['nl'] });
    act(() =>
      props().setChoices(
        [
          { text: 'NL', value: '' },
          { text: 'NL', value: 'x' },
        ],
        '',
      ),
    );
    expect(props().choicesRefused).not.toBeNull();
    act(() =>
      props().setChoices(
        [
          { text: 'NL', value: '' },
          { text: 'BE', value: 'be' },
        ],
        'NL',
      ),
    );
    expect(props().choicesRefused).toBeNull();
    expect(PdfLiveChanges.fileFieldChanges(doc).get('o:13')).toEqual({
      defaultOption: 'NL',
      choices: [
        { text: 'NL', value: 'NL' },
        { text: 'BE', value: 'be' },
      ],
    });
  });

  it('keeps a button’s words and action the file’s', () => {
    // "A button of the file keeps its words and its action".
    const { doc, view, props } = withFile();
    act(() => view.result.current.building!.onSelect('o:14'));
    act(() => props().setProperties({ label: 'Go' }));
    expect(PdfLiveChanges.fileFieldChanges(doc).size).toBe(0);
  });

  it('takes no change but its lock while locked', () => {
    const { doc, view, props } = withFile();
    act(() => view.result.current.building!.onSelect('o:9'));
    act(() => props().setProperties({ locked: true }));
    act(() => props().setProperties({ required: false }));
    expect(PdfLiveChanges.fileFieldChanges(doc).get('o:9')).toEqual({ locked: true });
    act(() => props().setProperties({ locked: false }));
    act(() => props().setProperties({ required: false }));
    expect(PdfLiveChanges.fileFieldChanges(doc).get('o:9')).toEqual({
      locked: false,
      required: false,
    });
  });

  // building-fields.md "Arranging fields": a place of the file's field moved and aligned as one built here, its box
  // on its own entry.
  it('is moved and aligned as one built here, each place on its own entry', () => {
    const { doc, view } = withFile();
    act(() =>
      view.result.current.building!.onPlace([{ id: 'o:9', rect: [10, 40, 110, 60] }], 'moved'),
    );
    expect(PdfLiveChanges.fileFieldChanges(doc).get('o:9')).toEqual({ rect: [10, 40, 110, 60] });
    act(() => view.result.current.building!.onSelect('o:9'));
    act(() => view.result.current.building!.onSelect('o:7', true));
    expect(view.result.current.building!.picked).toEqual(['o:9', 'o:7']);
    act(() => view.result.current.actions['align-objects-left']!.run());
    // To the box around them: o:7 stands left already.
    expect(PdfLiveChanges.fileFieldChanges(doc).get('o:9')).toEqual({ rect: [0, 40, 100, 60] });
    expect(PdfLiveChanges.fileFieldChanges(doc).has('o:7')).toBe(false);
    expect(debugLog).toHaveBeenCalledWith('[pdf] built-field-placed how=aligned count=1 page=1');
  });

  // building-fields.md "A field of the file": a place deleted is named in `removed`, shown no more, and not cut.
  it('is deleted as a place of the file', () => {
    const { doc, view } = withFile();
    act(() => view.result.current.building!.onRemove('o:9'));
    expect(PdfLiveChanges.removed(doc)).toEqual(new Map([['o:9', 'field']]));
    const entries = view.result.current.building!.built.get(PAGE) ?? [];
    expect(entries.map(({ id }) => id)).toEqual([
      'o:7',
      'o:8',
      'o:13',
      'o:14',
      'o:15',
      'o:16',
      'o:17',
      'o:18',
      'o:19',
    ]);
    expect(view.result.current.building!.picked).toEqual([]);
  });

  // building-fields.md "Arranging fields": a field of the file copied is a field built here.
  it('is duplicated as a field built here, holding what the panel shows for it', () => {
    const { doc, view } = withFile();
    act(() => view.result.current.building!.onSelect('o:15'));
    act(() => view.result.current.actions[DUPLICATE]!.run());
    const copies = [...PdfLiveChanges.builtFields(doc).values()];
    expect(copies).toHaveLength(1);
    expect(copies[0]).toMatchObject({
      type: 'text',
      name: 'Text 1',
      page: PAGE,
      rect: [
        PDF_PASTE_OFFSET_PT,
        200 - PDF_PASTE_OFFSET_PT,
        100 + PDF_PASTE_OFFSET_PT,
        220 - PDF_PASTE_OFFSET_PT,
      ],
      format: { kind: 'number', decimals: 2 },
      calculation: { kind: 'simple', fn: 'SUM' },
    });
    // The source stays the file's, unchanged.
    expect(PdfLiveChanges.fileFieldChanges(doc).size).toBe(0);
  });

  it('is cut as a copy and its place deleted; a button of the file is neither copied nor cut', () => {
    // "Cut deletes the place copied, as Delete does. A button of the file keeps its words and action alone".
    const { doc, view } = withFile();
    act(() => view.result.current.building!.onSelect('o:14'));
    expect(view.result.current.clip.selected).toEqual([]);
    expect(view.result.current.actions[DUPLICATE]).toBeUndefined();
    expect(view.result.current.clip.removeSelected()).toBe(false);
    act(() => view.result.current.building!.onSelect('o:9'));
    expect(view.result.current.clip.selected.map(({ name }) => name)).toEqual(['Note']);
    let cut = false;
    act(() => {
      cut = view.result.current.clip.removeSelected();
    });
    expect(cut).toBe(true);
    expect(PdfLiveChanges.removed(doc)).toEqual(new Map([['o:9', 'field']]));
  });

  it('cannot select a place the reader names none of', () => {
    const { view, props } = withFile();
    act(() => view.result.current.building!.onSelect('o:1'));
    expect(props().field).toBeNull();
  });
});
