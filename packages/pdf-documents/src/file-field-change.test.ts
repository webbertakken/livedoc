// A field of the file changed here (docs/specs/035-pdf-documents/building-fields.md "A field of the file";
// live-editing-and-storage.md "The layout": A field of the file changed here).
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { PdfLiveChanges } from './live-changes';
import { PdfChange, PdfChangeset } from './pdf-change';
import { FileFieldChanges } from './file-field-change';
import type { PageField } from './file-field';
import { FieldBehaviour } from './field-scripts';
import { FileFieldLooks } from './file-field-look';
import { FileFieldOptions } from './file-field-options';
import { FileFieldBehaviours, NO_FILE_FIELD_SCRIPTS } from './file-field-behaviour';
import { BUILT_FIELD_LOOK } from './built-field-look';
import { BuiltFields } from './built-field';

const place = (over: Partial<PageField> = {}): PageField => ({
  id: 'o:12',
  name: 'Name',
  type: 'text',
  rect: [10, 20, 110, 40],
  value: '',
  on: null,
  onValue: '',
  options: [],
  label: 'Your name',
  readOnly: false,
  required: true,
  hidden: false,
  visibility: 'visible',
  multiline: false,
  comb: false,
  maxLength: 0,
  password: false,
  signed: false,
  severalChoices: false,
  ownValue: false,
  behaviour: FieldBehaviour.none(),
  ...over,
});

describe('FileFieldChanges', () => {
  it('names a place by its widget object number, as a mark the file came with is named', () => {
    // live-editing-and-storage.md "The layout": `o:<object number>` in the stored file.
    expect(FileFieldChanges.idOf(12)).toBe('o:12');
    expect(FileFieldChanges.isId('o:12')).toBe(true);
    expect(FileFieldChanges.isId('n:abc')).toBe(false);
    expect(FileFieldChanges.isId('o:0')).toBe(false);
    expect(FileFieldChanges.isId('o:1.5')).toBe(false);
    expect(FileFieldChanges.objectNumber('o:12')).toBe(12);
    expect(FileFieldChanges.objectNumber('p:12')).toBeNull();
  });

  it('reads only what was changed, the defaults too, a malformed property as none', () => {
    // "it holds only what was changed there, each property a whole value, the file's own default too".
    expect(
      FileFieldChanges.parse({
        tooltip: '',
        visibility: 'visible',
        readOnly: false,
        required: true,
        locked: true,
      }),
    ).toEqual({
      tooltip: '',
      visibility: 'visible',
      readOnly: false,
      required: true,
      locked: true,
    });
    expect(
      FileFieldChanges.parse({
        tooltip: 'x'.repeat(10_000),
        visibility: 'sideways',
        readOnly: 'yes',
        other: 1,
      }),
    ).toEqual({});
    expect(FileFieldChanges.parse('nothing')).toBeNull();
    // building-fields.md "Arranging fields": a box of some area within the coordinates' bounds.
    expect(FileFieldChanges.parse({ rect: [10, 20, 30, 40] })).toEqual({ rect: [10, 20, 30, 40] });
    expect(FileFieldChanges.parse({ rect: [30, 20, 10, 40] })).toEqual({});
    expect(FileFieldChanges.parse({ rect: [0, 0, 1e9, 10] })).toEqual({});
    expect(FileFieldChanges.parse({ rect: [0, 0, 10] })).toEqual({});
    // live-editing-and-storage.md "The layout": its Look as a built field's entry holds it, a new field's value too.
    expect(
      FileFieldChanges.parse({
        fill: 'none',
        border: '#ff0000',
        fontSize: 12,
        font: 'Comic',
        rotation: 45,
      }),
    ).toEqual({ fill: 'none', border: '#ff0000', fontSize: 12 });
    // Its Options by the same names, and a choice's options whole, each shown name its own.
    expect(
      FileFieldChanges.parse({
        limit: 0,
        alignment: 'sideways',
        glyph: 'star',
        choices: [{ text: 'A', value: 'a' }],
      }),
    ).toEqual({ limit: 0, glyph: 'star', choices: [{ text: 'A', value: 'a' }] });
    for (const choices of [
      [],
      [{ text: '', value: '' }],
      [
        { text: 'A', value: 'a' },
        { text: 'A', value: 'b' },
      ],
      'A',
    ])
      expect(FileFieldChanges.parse({ choices })).toEqual({});
  });

  it("reads a place's Look as the file says, its changes over it", () => {
    // building-fields.md "A field of the file": Look, read from the file first.
    const read = FileFieldLooks.read({ bc: [0], bg: [1], da: '/Helv 10 Tf 0 g' });
    expect(FileFieldChanges.look(read, { fill: 'none', fontSize: 14 })).toEqual({
      ...read.look,
      fill: 'none',
      fontSize: 14,
    });
    expect(FileFieldChanges.look(undefined, {})).toEqual(BUILT_FIELD_LOOK);
    const built = FileFieldChanges.asBuilt(
      place(),
      'p:3',
      { border: '#00ff00' },
      { ...read, scripts: NO_FILE_FIELD_SCRIPTS, ...FileFieldOptions.read('text', {}) },
    );
    expect(BuiltFields.look(built)).toEqual({ ...read.look, border: '#00ff00' });
  });

  it("reads a place's Options and a choice's options as the file says, its changes over them", () => {
    // building-fields.md "A field of the file": Options, read from the file first.
    const text = {
      ...FileFieldLooks.read({}),
      scripts: NO_FILE_FIELD_SCRIPTS,
      ...FileFieldOptions.read('text', { q: 2, maxLen: 8 }),
    };
    expect(FileFieldChanges.options('text', text, { limit: 4 })).toMatchObject({
      alignment: 'right',
      limit: 4,
    });
    expect(FileFieldChanges.options('radio', undefined, {}).glyph).toBe('circle');
    expect(
      BuiltFields.optionProperties(FileFieldChanges.asBuilt(place(), 'p:3', { comb: true }, text)),
    ).toMatchObject({ alignment: 'right', limit: 8, comb: true });
    const country = place({ type: 'dropdown', options: [{ label: 'Netherlands', chosen: false }] });
    const choice = {
      ...FileFieldLooks.read({}),
      scripts: NO_FILE_FIELD_SCRIPTS,
      ...FileFieldOptions.read('dropdown', { opt: [['nl', 'Netherlands']], dv: 'nl' }),
    };
    const built = FileFieldChanges.asBuilt(country, 'p:3', {}, choice);
    expect(BuiltFields.choices(built)).toEqual([{ text: 'Netherlands', value: 'nl' }]);
    expect(BuiltFields.optionProperties(built).defaultOption).toBe('Netherlands');
    const renamed = FileFieldChanges.asBuilt(
      country,
      'p:3',
      { choices: [{ text: 'NL', value: 'NL' }] },
      choice,
    );
    expect(BuiltFields.choices(renamed)).toEqual([{ text: 'NL', value: 'NL' }]);
    // Read none, its labels stand.
    expect(BuiltFields.choices(FileFieldChanges.asBuilt(country, 'p:3', {}))).toEqual([
      { text: 'Netherlands', value: 'Netherlands' },
    ]);
  });

  it("reads a place's General as the file says, its changes over it", () => {
    // "General: ... as a field built here's, read from the file first."
    expect(FileFieldChanges.general(place(), {})).toEqual({
      tooltip: 'Your name',
      visibility: 'visible',
      readOnly: false,
      required: true,
      locked: false,
    });
    expect(
      FileFieldChanges.general(place(), { tooltip: '', required: false, visibility: 'no-print' }),
    ).toEqual({
      tooltip: '',
      visibility: 'no-print',
      readOnly: false,
      required: false,
      locked: false,
    });
  });

  it('sets each property that differs as a whole value, never unsetting one', () => {
    // "a tooltip emptied is '', never absent".
    const shown = FileFieldChanges.general(place(), {});
    expect(FileFieldChanges.delta(shown, { tooltip: '', readOnly: false })).toEqual({
      set: { tooltip: '' },
      unset: [],
    });
    expect(FileFieldChanges.delta(shown, { required: true })).toEqual({ set: {}, unset: [] });
  });

  it("keeps the field's own properties apart from each place's", () => {
    // "The tooltip, read-only and required are the field's"; "The look is the field's"; the rest each place's.
    expect(
      FileFieldChanges.shared({
        tooltip: 'a',
        visibility: 'hidden',
        locked: true,
        fill: '#ffffff',
      }),
    ).toEqual({ tooltip: 'a', fill: '#ffffff' });
  });

  it('reads a place as a field of its type for the panel, a tick box and a choice by what it holds', () => {
    expect(FileFieldChanges.asBuilt(place(), 'p:3', { tooltip: 'Changed' })).toMatchObject({
      type: 'text',
      name: 'Name',
      page: 'p:3',
      rect: [10, 20, 110, 40],
      tooltip: 'Changed',
      required: true,
    });
    expect(
      FileFieldChanges.asBuilt(place({ type: 'tick-box', onValue: 'On' }), 'p:3', {}),
    ).toMatchObject({ type: 'tick-box', option: 'On' });
    expect(
      FileFieldChanges.asBuilt(
        place({ type: 'dropdown', options: [{ label: 'A', chosen: false }] }),
        'p:3',
        {},
      ),
    ).toMatchObject({ type: 'dropdown', options: ['A'] });
    expect(
      FileFieldChanges.asBuilt(place({ visibility: 'print-only' }), 'p:3', { locked: true }),
    ).toMatchObject({ visibility: 'print-only', locked: true });
    expect(FileFieldChanges.asBuilt(place(), 'p:3', { rect: [0, 0, 50, 20] }).rect).toEqual([
      0, 0, 50, 20,
    ]);
  });
});

// live-editing-and-storage.md "The layout": A field of the file changed here.
describe("a file's field changed live", () => {
  it('is put on its first change, set after, and read back by place', () => {
    const doc = new Y.Doc();
    const first = PdfChange.changeFileField('o:12', { tooltip: '' }, false)!;
    expect(first).toEqual({ root: 'fields', id: 'o:12', put: { tooltip: '' } });
    expect(PdfChangeset.apply(doc, [first]).ok).toBe(true);
    const next = PdfChange.changeFileField('o:12', { readOnly: true }, true)!;
    expect(PdfChangeset.apply(doc, [next]).ok).toBe(true);
    expect(PdfChange.changeFileField('o:12', {}, true)).toBeNull();
    expect(PdfLiveChanges.fileFieldChanges(doc)).toEqual(
      new Map([['o:12', { tooltip: '', readOnly: true }]]),
    );
    // A field built here is no place of the file's.
    expect(PdfLiveChanges.builtFields(doc).size).toBe(0);
  });

  it('takes no change but to its lock while locked', () => {
    // building-fields.md "Properties": Locked, refused with pdf_field_locked.
    const doc = new Y.Doc();
    PdfChangeset.apply(doc, [PdfChange.changeFileField('o:12', { locked: true }, false)!]);
    expect(
      PdfChangeset.apply(doc, [PdfChange.changeFileField('o:12', { tooltip: 'x' }, true)!]),
    ).toMatchObject({ ok: false, refusal: 'pdf_field_locked' });
    expect(
      PdfChangeset.apply(doc, [PdfChange.changeFileField('o:12', { locked: false }, true)!]).ok,
    ).toBe(true);
  });
});

describe("a file's field's Format, Validate and Calculate", () => {
  it('reads each as a whole value, None as null, one malformed as none', () => {
    // live-editing-and-storage.md "The layout": `format`, `datePattern`, `range` and `calculation`, `null` for None.
    expect(
      FileFieldChanges.parse({
        format: null,
        datePattern: 'yyyy-mm-dd',
        range: { least: 1, most: null },
        calculation: { kind: 'formula', formula: 'a + b' },
      }),
    ).toEqual({
      format: null,
      datePattern: 'yyyy-mm-dd',
      range: { least: 1, most: null },
      calculation: { kind: 'formula', formula: 'a + b' },
    });
    expect(
      FileFieldChanges.parse({
        format: { kind: 'number' },
        datePattern: 'yyyy',
        range: { least: 2, most: 1 },
        calculation: null,
      }),
    ).toEqual({ calculation: null });
  });

  it('shares them with every place of the field', () => {
    // "Format, Validate and Calculate are the field's, as the look is".
    expect(
      FileFieldChanges.shared({
        format: null,
        range: null,
        calculation: null,
        visibility: 'hidden',
      }),
    ).toEqual({ format: null, range: null, calculation: null });
  });

  it('shows a text field formatted as a date as a date field, its type the file’s', () => {
    const read = {
      ...FileFieldLooks.read({}),
      ...FileFieldOptions.read('text', {}),
      scripts: FileFieldBehaviours.read({
        keystroke: '',
        format: 'AFDate_FormatEx("dd/mm/yyyy");',
        validate: '',
        calculate: 'AFSimple_Calculate("SUM", new Array("a"));',
      }),
    };
    expect(FileFieldChanges.asBuilt(place(), 'p:3', {}, read)).toMatchObject({
      type: 'date',
      datePattern: 'dd/mm/yyyy',
      calculation: { kind: 'simple', fn: 'SUM', fields: ['a'] },
    });
    const text = FileFieldChanges.asBuilt(
      place(),
      'p:3',
      {
        format: { kind: 'time', pattern: 'HH:MM' },
        calculation: null,
        range: { least: 0, most: 9 },
      },
      read,
    );
    expect(text).toMatchObject({
      type: 'text',
      format: { kind: 'time' },
      range: { least: 0, most: 9 },
    });
    expect(text).not.toHaveProperty('calculation');
    expect(FileFieldChanges.asBuilt(place(), 'p:3', {}, undefined)).not.toHaveProperty('format');
  });
});
