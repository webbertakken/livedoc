// docs/specs/035-pdf-documents/building-fields.md "Properties": Look; live-editing-and-storage.md "The layout": each
// key held only where it is not the new field's, within what is offered.
import { describe, expect, it } from 'vitest';
import { BuiltFields, type BuiltField } from './built-field';
import { BUILT_FIELD_LOOK, BuiltFieldLooks } from './built-field-look';
import { PageName } from './page-name';

const text: BuiltField = {
  type: 'text',
  name: 'Name',
  page: PageName.ofObject(3),
  rect: [72, 700, 272, 724],
  added: 1,
};

describe('a built field’s Look', () => {
  it('is a grey thin solid border, no fill, Helvetica 12 points, black and upright where none is held', () => {
    expect(BuiltFields.look(text)).toEqual({
      border: '#999999',
      lineWidth: 1,
      borderStyle: 'solid',
      fill: 'none',
      font: 'Helvetica',
      fontSize: 12,
      textColour: '#000000',
      rotation: 0,
    });
  });

  it('reads each key held, and keeps them through the entry', () => {
    const held = {
      border: 'none',
      lineWidth: 3,
      borderStyle: 'bevelled',
      fill: '#ffeecc',
      font: 'Courier-BoldOblique',
      fontSize: 0,
      textColour: '#336699',
      rotation: 270,
    } as const;
    const field = { ...text, ...held };
    expect(BuiltFields.parse(BuiltFields.written(field))).toEqual(field);
    expect(BuiltFields.look(field)).toEqual(held);
  });

  it('reads none malformed, not offered, or holding the new field’s own value', () => {
    for (const wrong of [
      { border: 'red' },
      { border: '#999999' },
      { lineWidth: 1 },
      { lineWidth: 4 },
      { borderStyle: 'dotted' },
      { borderStyle: 'solid' },
      { font: 'Arial' },
      { font: 'Helvetica' },
      { font: 'Symbol' },
      { fill: 'none' },
      { fill: '#FFFFFF' },
      { fontSize: 13 },
      { fontSize: 12 },
      { textColour: '#000000' },
      { rotation: 45 },
      { rotation: 0 },
    ]) {
      expect(BuiltFieldLooks.held(wrong)).toBeNull();
      expect(BuiltFields.parse({ ...text, ...wrong })).toBeNull();
    }
  });

  it('sets what changes and unsets what returns to the new field’s look', () => {
    const field = { ...text, fill: '#ffeecc', rotation: 90 } as const;
    expect(BuiltFields.delta(field, { ...BUILT_FIELD_LOOK, border: 'none', fontSize: 0 })).toEqual({
      set: { border: 'none', fontSize: 0 },
      unset: ['fill', 'rotation'],
    });
  });
});
