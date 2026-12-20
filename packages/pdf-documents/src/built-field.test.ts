import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { BUILT_TICK_BOX_OPTION, BuiltFields, type BuiltField } from './built-field';
import { PdfCertifiedChanges } from './certified-changes';
import { PdfLiveChanges } from './live-changes';
import { PdfChange, PdfChangeset } from './pdf-change';
import { PageName } from './page-name';
import { PDF_FIELD_NAME_MAX_CHARS, PDF_FIELD_OPTIONS_MAX, PDF_MAX_COORDINATE } from './limits';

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
