// A field of the file's Options as read (docs/specs/035-pdf-documents/building-fields.md "A field of the file":
// Options).
import { describe, expect, it } from 'vitest';
import { BUILT_FIELD_OPTION_DEFAULTS } from './built-field-option-properties';
import { FileFieldOptions } from './file-field-options';

describe('FileFieldOptions.read', () => {
  it('reads a text field’s alignment, default value, flags and limit', () => {
    // "a text field's alignment (Q), default value (DV), Multi-line, Scroll long text, Password and Comb (its Ff
    // flags) and character limit (MaxLen)".
    expect(
      FileFieldOptions.read('text', {
        q: 2,
        dv: 'Hello',
        ff: (1 << 12) | (1 << 23),
        maxLen: 40,
      }).options,
    ).toMatchObject({
      alignment: 'right',
      defaultValue: 'Hello',
      multiLine: true,
      scrolls: false,
      password: false,
      comb: false,
      limit: 40,
    });
    expect(
      FileFieldOptions.read('text', { q: 1, ff: (1 << 13) | (1 << 24), maxLen: 6 }).options,
    ).toMatchObject({ alignment: 'centre', password: true, comb: true, limit: 6 });
    // A limit past LiveDoc's, or none of a whole number, reads as none past it.
    expect(FileFieldOptions.read('text', { maxLen: 2.5 }).options.limit).toBe(0);
    expect(FileFieldOptions.read('text', {}).options).toEqual(BUILT_FIELD_OPTION_DEFAULTS);
  });

  it('reads a tick box’s glyph from its CA and whether it is on by default, a radio button a circle with none', () => {
    // "a tick for a tick box and a circle for a radio button where it has none".
    expect(FileFieldOptions.read('tick-box', { ca: '8', dv: 'Yes', onState: 'Yes' })).toMatchObject(
      { options: { glyph: 'cross', ticked: true }, theFiles: {} },
    );
    expect(FileFieldOptions.read('tick-box', {}).options.glyph).toBe('tick');
    expect(FileFieldOptions.read('radio', { dv: 'S', onState: 'L' }).options).toMatchObject({
      glyph: 'circle',
      ticked: false,
    });
    // "A glyph the panel does not offer shows as one more choice, Mark (the file's)".
    expect(FileFieldOptions.read('radio', { ca: 'q' }).theFiles).toEqual({ glyph: 'Mark' });
  });

  it('reads a dropdown’s options with their stored values, its flags and its default by its stored value', () => {
    // "a dropdown's and a list's options with their stored values (Opt), Sorted, Typing allowed and Several allowed
    // (Ff) and default option (DV)".
    const read = FileFieldOptions.read('dropdown', {
      opt: [['nl', 'Netherlands'], 'Norway'],
      ff: (1 << 19) | (1 << 18),
      dv: 'nl',
    });
    expect(read.choices).toEqual([
      { text: 'Netherlands', value: 'nl' },
      { text: 'Norway', value: 'Norway' },
    ]);
    expect(read.options).toMatchObject({
      sorted: true,
      typing: true,
      defaultOption: 'Netherlands',
    });
    expect(
      FileFieldOptions.read('list', { opt: ['A'], ff: 1 << 21, dv: 'Z' }).options,
    ).toMatchObject({ several: true, defaultOption: '' });
  });

  it('reads no choices for a field of another type', () => {
    expect(FileFieldOptions.read('text', { opt: ['A'] }).choices).toEqual([]);
  });
});
