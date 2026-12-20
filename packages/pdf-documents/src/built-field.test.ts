import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  BUILT_FIELD_OPTIONS,
  BUILT_FIELD_SIZES_PT,
  BUILT_FIELD_TYPES,
  BUILT_FIELD_WORDS,
  BUILT_RADIO_OPTION,
  BUILT_TICK_BOX_OPTION,
  BuiltFields,
  type BuiltField,
  type BuiltFieldType,
} from './built-field';
import { PdfCertifiedChanges } from './certified-changes';
import { PdfLiveChanges } from './live-changes';
import { PdfChange, PdfChangeset } from './pdf-change';
import { PageName } from './page-name';
import {
  PDF_FIELD_NAME_MAX_CHARS,
  PDF_FIELD_OPTIONS_MAX,
  PDF_MAX_COORDINATE,
  PDF_NAME_MAX_CHARS,
  PDF_OBJECT_MIN_SIZE_PT,
} from './limits';

const page = PageName.ofObject(3);
const text: BuiltField = {
  type: 'text',
  name: 'applicant.name',
  page,
  rect: [72, 700, 272, 724],
  added: 1,
};

// live-editing-and-storage.md "The layout": a field built here is the fields root's entry by a fresh id.
describe('BuiltFields', () => {
  it('reads each type with what it holds', () => {
    expect(BuiltFields.parse(BuiltFields.written(text))).toEqual(text);
    expect(BuiltFields.parse({ ...text, type: 'tick-box' })).toEqual({
      ...text,
      type: 'tick-box',
      option: BUILT_TICK_BOX_OPTION,
    });
    expect(BuiltFields.parse({ ...text, type: 'radio', option: 'Card' })).toMatchObject({
      option: 'Card',
    });
    expect(BuiltFields.parse({ ...text, type: 'list', options: ['A', 'B'] })).toMatchObject({
      options: ['A', 'B'],
    });
    expect(BuiltFields.parse({ ...text, type: 'button', action: 'reset' })).toMatchObject({
      action: 'reset',
    });
    expect(BuiltFields.parse({ ...text, type: 'button', action: { page } })).toMatchObject({
      action: { page },
    });
  });

  it('reads none past its limits, malformed, or holding another type’s property', () => {
    for (const wrong of [
      { ...text, type: 'barcode' },
      { ...text, name: '' },
      { ...text, name: 'a..b' },
      { ...text, name: '.a' },
      { ...text, name: 'x'.repeat(PDF_FIELD_NAME_MAX_CHARS + 1) },
      { ...text, page: 'nope' },
      { ...text, rect: [10, 10, 10, 20] },
      { ...text, rect: [0, 0, PDF_MAX_COORDINATE + 1, 20] },
      { ...text, rect: [0, 0, 10] },
      { ...text, added: -1 },
      { ...text, option: 'Yes' },
      { ...text, type: 'radio' },
      { ...text, type: 'dropdown', options: [] },
      { ...text, type: 'dropdown', options: [''] },
      {
        ...text,
        type: 'list',
        options: Array.from({ length: PDF_FIELD_OPTIONS_MAX + 1 }, () => 'a'),
      },
      { ...text, type: 'button', action: 'submit' },
      { ...text, type: 'button', action: { page: 'x' } },
      'text',
    ])
      expect(BuiltFields.parse(wrong)).toBeNull();
  });

  it('makes fresh ids, and tells one', () => {
    const id = BuiltFields.fresh();
    expect(BuiltFields.isId(id)).toBe(true);
    expect(BuiltFields.isId('p:3')).toBe(false);
  });
});

describe('fields built in the live changes', () => {
  it('holds them in the order built, each taken back', () => {
    const doc = new Y.Doc();
    const later = { ...text, name: 'later', added: 5 };
    const made = PdfChangeset.apply(doc, [
      PdfChange.builtField('n:b', later),
      PdfChange.builtField('n:a', text),
    ]);
    expect([...PdfLiveChanges.builtFields(doc)]).toEqual([
      ['n:a', text],
      ['n:b', later],
    ]);
    expect(PdfLiveChanges.isEmpty(doc)).toBe(false);
    PdfChangeset.apply(doc, [PdfChange.removeBuiltField('n:b')]);
    expect([...PdfLiveChanges.builtFields(doc).keys()]).toEqual(['n:a']);
    if (made.ok) PdfChangeset.apply(doc, made.back);
    expect(PdfLiveChanges.builtFields(doc).size).toBe(0);
  });

  // building-fields.md "In the file": a certification refuses a field built, as a change to the pages.
  it('is refused by any certification', () => {
    const doc = new Y.Doc();
    PdfCertifiedChanges.hold(doc, 'fields-and-marks');
    expect(PdfChangeset.apply(doc, [PdfChange.builtField('n:a', text)])).toMatchObject({
      ok: false,
      refusal: 'pdf_certified',
    });
  });
});

// building-fields.md "Properties": General; live-editing-and-storage.md "The layout": each set where not its default.
describe('a built field’s General properties', () => {
  const general = {
    ...text,
    tooltip: 'Your full name',
    visibility: 'print-only',
    readOnly: true,
    required: true,
  } as const;

  it('reads them where set, and their defaults where absent', () => {
    expect(BuiltFields.parse(BuiltFields.written(general))).toEqual(general);
    expect(BuiltFields.general(text)).toEqual({
      tooltip: '',
      visibility: 'visible',
      readOnly: false,
      required: false,
      locked: false,
    });
    expect(BuiltFields.general(general)).toEqual({
      tooltip: 'Your full name',
      visibility: 'print-only',
      readOnly: true,
      required: true,
      locked: false,
    });
  });

  it('reads none malformed or past its limit', () => {
    for (const wrong of [
      { ...text, tooltip: '' },
      { ...text, tooltip: 'x'.repeat(PDF_NAME_MAX_CHARS + 1) },
      { ...text, tooltip: 3 },
      { ...text, visibility: 'visible' },
      { ...text, visibility: 'faint' },
      { ...text, readOnly: false },
      { ...text, required: 'yes' },
      { ...text, locked: false },
    ])
      expect(BuiltFields.parse(wrong)).toBeNull();
  });

  it('sets what changes and unsets what returns to its default, touching nothing else', () => {
    expect(BuiltFields.generalDelta(text, { tooltip: 'Name', visibility: 'hidden' })).toEqual({
      set: { tooltip: 'Name', visibility: 'hidden' },
      unset: [],
    });
    expect(
      BuiltFields.generalDelta(general, {
        tooltip: '',
        visibility: 'visible',
        readOnly: false,
        required: true,
      }),
    ).toEqual({ set: {}, unset: ['tooltip', 'visibility', 'readOnly'] });
    expect(PdfChange.changeBuiltField('n:a', BuiltFields.generalDelta(text, {}))).toBeNull();
  });

  // building-fields.md "Together and in the file": two people changing one field, the later write wins per property.
  it('keeps two people’s changes to two properties of one field', () => {
    const doc = new Y.Doc();
    PdfChangeset.apply(doc, [PdfChange.builtField('n:a', text)]);
    const other = new Y.Doc();
    Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
    PdfChangeset.apply(doc, [
      PdfChange.changeBuiltField('n:a', BuiltFields.generalDelta(text, { tooltip: 'Name' }))!,
    ]);
    PdfChangeset.apply(other, [
      PdfChange.changeBuiltField('n:a', BuiltFields.generalDelta(text, { required: true }))!,
    ]);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));
    expect(PdfLiveChanges.builtFields(doc).get('n:a')).toEqual({
      ...text,
      tooltip: 'Name',
      required: true,
    });
  });
});

// building-fields.md "Properties": Type, within its family where it holds the value filled; what a changed one keeps.
describe('a built field’s type', () => {
  const list: BuiltField = { ...text, type: 'list', options: ['Red', 'Blue'] };
  const tick: BuiltField = { ...text, type: 'tick-box', option: 'Agreed' };

  it('is offered within its family, its own first, or its own alone', () => {
    expect(BuiltFields.typesFor(text, null)).toEqual(['text', 'date', 'dropdown', 'list']);
    expect(BuiltFields.typesFor(tick, null)).toEqual(['tick-box', 'radio']);
    expect(BuiltFields.typesFor({ ...text, type: 'signature' }, null)).toEqual(['signature']);
  });

  it('is offered only where it holds the value filled', () => {
    expect(BuiltFields.typesFor(text, 'Ada')).toEqual(['text', 'date']);
    expect(BuiltFields.typesFor(list, 'Red')).toEqual(['list', 'text', 'date', 'dropdown']);
    expect(BuiltFields.typesFor(list, 'Green')).toEqual(['list', 'text', 'date']);
    expect(BuiltFields.typesFor(list, ['Red', 'Blue'])).toEqual(['list']);
    expect(BuiltFields.typesFor(tick, 'Agreed')).toEqual(['tick-box', 'radio']);
  });

  it('keeps its name, place, box and General, carrying options and option within the family', () => {
    const general = { tooltip: 'Colour', required: true, locked: true } as const;
    expect(BuiltFields.retyped({ ...list, ...general }, 'dropdown')).toEqual({
      ...list,
      ...general,
      type: 'dropdown',
    });
    expect(BuiltFields.retyped(tick, 'radio')).toEqual({ ...tick, type: 'radio' });
    expect(BuiltFields.retyped(text, 'list')).toEqual({
      ...text,
      type: 'list',
      options: BUILT_FIELD_OPTIONS,
    });
    expect(BuiltFields.retyped(list, 'date')).toEqual({ ...text, type: 'date' });
  });
});

// building-fields.md "Properties": Locked; live-editing-and-storage.md "The layout": refused with pdf_field_locked.
describe('a locked built field', () => {
  it('takes no change but to its lock, nor a type, and is still deleted', () => {
    const doc = new Y.Doc();
    PdfChangeset.apply(doc, [PdfChange.builtField('n:a', { ...text, locked: true })]);
    const refused = (change: PdfChange) =>
      expect(PdfChangeset.apply(doc, [change])).toMatchObject({
        ok: false,
        refusal: 'pdf_field_locked',
      });
    refused(PdfChange.changeBuiltField('n:a', { set: { tooltip: 'x' }, unset: [] })!);
    refused(PdfChange.changeBuiltField('n:a', { set: { locked: true }, unset: ['required'] })!);
    refused(PdfChange.builtField('n:a', { ...text, type: 'date' }));
    expect(
      PdfChangeset.apply(doc, [PdfChange.changeBuiltField('n:a', { set: {}, unset: ['locked'] })!])
        .ok,
    ).toBe(true);
    PdfChangeset.apply(doc, [PdfChange.builtField('n:a', { ...text, locked: true })]);
    expect(PdfChangeset.apply(doc, [PdfChange.removeBuiltField('n:a')]).ok).toBe(true);
  });
});

// building-fields.md "The field tools": a new field named by its type's word and a number, holding its defaults.
describe('a new field', () => {
  it('is named one past the highest number its word holds, from 1', () => {
    expect(BuiltFields.nameFor('text', [])).toBe('Text 1');
    expect(BuiltFields.nameFor('text', ['Text 1', 'Text 7', 'Texts 9', 'Date 12', 'Text 2b'])).toBe(
      'Text 8',
    );
    expect(BuiltFields.nameFor('tick-box', ['Tick box 2', 'Tick 5'])).toBe('Tick box 3');
  });

  it('holds what its type holds by default', () => {
    const made = (type: BuiltFieldType) => BuiltFields.made(type, 'A', page, [0, 0, 10, 10], 5);
    expect(made('text')).toEqual({ type: 'text', name: 'A', page, rect: [0, 0, 10, 10], added: 5 });
    expect(made('tick-box')).toMatchObject({ option: BUILT_TICK_BOX_OPTION });
    expect(made('radio')).toMatchObject({ option: BUILT_RADIO_OPTION });
    expect(made('list')).toMatchObject({ options: BUILT_FIELD_OPTIONS });
    expect(made('button')).toMatchObject({ action: 'reset' });
    for (const type of BUILT_FIELD_TYPES)
      expect(BuiltFields.parse(BuiltFields.written(made(type)))).toEqual(made(type));
  });

  it('has a size by a press and a word for every type', () => {
    for (const type of BUILT_FIELD_TYPES) {
      expect(BUILT_FIELD_SIZES_PT[type].width).toBeGreaterThanOrEqual(PDF_OBJECT_MIN_SIZE_PT);
      expect(BUILT_FIELD_SIZES_PT[type].height).toBeGreaterThanOrEqual(PDF_OBJECT_MIN_SIZE_PT);
      expect(BUILT_FIELD_WORDS[type]).not.toBe('');
    }
  });
});
