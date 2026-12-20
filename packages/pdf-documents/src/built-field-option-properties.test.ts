// docs/specs/035-pdf-documents/building-fields.md "Properties": Options; live-editing-and-storage.md "The layout": a
// text field's alignment, default value, multi-line, scrolling, limit, password and comb, a date field's alignment and
// default value; each key held only where it is not a new field's; options that do not go together read as the panel
// shows them.
import { describe, expect, it } from 'vitest';
import { BuiltFields, type BuiltField } from './built-field';
import { BUILT_FIELD_OPTION_DEFAULTS, BuiltFieldOptions } from './built-field-option-properties';
import { PageName } from './page-name';

const text: BuiltField = {
  type: 'text',
  name: 'Name',
  page: PageName.ofObject(3),
  rect: [72, 700, 272, 724],
  added: 1,
};

describe('a built field’s Options', () => {
  it('is left, no default value, one line, scrolling, no limit, no password and no comb where none is held', () => {
    expect(BuiltFields.optionProperties(text)).toEqual({
      alignment: 'left',
      defaultValue: '',
      multiLine: false,
      scrolls: true,
      limit: 0,
      password: false,
      comb: false,
      glyph: 'tick',
      ticked: false,
      sorted: false,
      defaultOption: '',
      typing: false,
      several: false,
      label: '',
    });
  });

  it('holds a button’s label alone', () => {
    const button = { ...text, type: 'button', action: 'reset', label: 'Start again' } as const;
    expect(BuiltFields.parse(button)).toEqual(button);
    expect(BuiltFields.optionProperties(button).label).toBe('Start again');
    expect(BuiltFields.parse({ ...button, label: '' })).toBeNull();
    expect(BuiltFields.parse({ ...text, label: 'Go' })).toBeNull();
  });

  it('reads each key a text field holds, and keeps them through the entry', () => {
    const held = {
      alignment: 'right',
      defaultValue: 'Ada',
      scrolls: false,
      limit: 8,
      comb: true,
    } as const;
    const field = { ...text, ...held };
    expect(BuiltFields.parse(BuiltFields.written(field))).toEqual(field);
    expect(BuiltFields.optionProperties(field)).toEqual({
      ...BUILT_FIELD_OPTION_DEFAULTS,
      ...held,
    });
  });

  it('holds a date field’s alignment and default value alone', () => {
    const date = { ...text, type: 'date' } as const;
    expect(BuiltFields.parse({ ...date, alignment: 'centre', defaultValue: '2026-12-21' })).toEqual(
      {
        ...date,
        alignment: 'centre',
        defaultValue: '2026-12-21',
      },
    );
    expect(BuiltFields.parse({ ...date, multiLine: true })).toBeNull();
    expect(BuiltFields.parse({ ...text, glyph: 'star' })).toBeNull();
    expect(
      BuiltFields.parse({ ...text, type: 'tick-box', option: 'Yes', alignment: 'right' }),
    ).toBeNull();
  });

  it('reads none malformed, past its limits, or holding the new field’s own value', () => {
    for (const wrong of [
      { alignment: 'left' },
      { alignment: 'justify' },
      { defaultValue: '' },
      { defaultValue: 'x'.repeat(100_001) },
      { multiLine: false },
      { scrolls: true },
      { limit: 0 },
      { limit: 1.5 },
      { limit: 100_001 },
      { password: 'yes' },
      { comb: false },
    ]) {
      expect(BuiltFieldOptions.held('text', wrong)).toBeNull();
      expect(BuiltFields.parse({ ...text, ...wrong })).toBeNull();
    }
  });

  it('reads options that do not go together as the panel shows them', () => {
    const of = (held: object) => BuiltFieldOptions.of('text', held);
    expect(of({ comb: true }).comb).toBe(false);
    expect(of({ comb: true, limit: 5, multiLine: true }).comb).toBe(false);
    expect(of({ comb: true, limit: 5, password: true }).comb).toBe(false);
    expect(of({ comb: true, limit: 5 }).comb).toBe(true);
    expect(of({ defaultValue: 'secret', password: true }).defaultValue).toBe('');
    expect(of({ defaultValue: 'one\ntwo' }).defaultValue).toBe('one two');
    expect(of({ defaultValue: 'one\ntwo', multiLine: true }).defaultValue).toBe('one\ntwo');
    expect(of({ defaultValue: 'Ada Lovelace', limit: 3 }).defaultValue).toBe('Ada');
  });

  it('holds a tick box’s and a radio button’s glyph and default, a radio button a circle where none is held', () => {
    const tick = { ...text, type: 'tick-box', option: 'Yes' } as const;
    const radio = { ...text, type: 'radio', option: 'Card' } as const;
    expect(BuiltFields.optionProperties(tick)).toMatchObject({ glyph: 'tick', ticked: false });
    expect(BuiltFields.optionProperties(radio)).toMatchObject({ glyph: 'circle', ticked: false });
    const starred = { ...tick, glyph: 'star', ticked: true } as const;
    expect(BuiltFields.parse(BuiltFields.written(starred))).toEqual(starred);
    for (const wrong of [{ glyph: 'tick' }, { glyph: 'heart' }, { ticked: false }])
      expect(BuiltFields.parse({ ...tick, ...wrong })).toBeNull();
    expect(BuiltFields.parse({ ...radio, glyph: 'circle' })).toBeNull();
    expect(BuiltFields.parse({ ...radio, glyph: 'tick' })).toEqual({ ...radio, glyph: 'tick' });
  });

  it('drops an option a new type holds as its own default', () => {
    const tick = {
      ...text,
      type: 'tick-box',
      option: 'Yes',
      glyph: 'circle',
      ticked: true,
    } as const;
    expect(BuiltFields.retyped(tick, 'radio')).toEqual({
      ...text,
      type: 'radio',
      option: 'Yes',
      ticked: true,
    });
    expect(BuiltFields.delta(BuiltFields.retyped(tick, 'radio'), { glyph: 'circle' })).toEqual({
      set: {},
      unset: [],
    });
  });

  it('holds a dropdown’s and a list’s stored values, sorting, default option, typing and several', () => {
    const dropdown = {
      ...text,
      type: 'dropdown',
      options: ['Pear', 'Apple', 'Fig'],
      optionValues: ['P', '', 'F'],
      sorted: true,
      defaultOption: 'Fig',
      typing: true,
    } as const;
    expect(BuiltFields.parse(BuiltFields.written(dropdown))).toEqual(dropdown);
    expect(BuiltFields.choices(dropdown)).toEqual([
      { text: 'Apple', value: 'Apple' },
      { text: 'Fig', value: 'F' },
      { text: 'Pear', value: 'P' },
    ]);
    expect(BuiltFields.optionProperties(dropdown)).toMatchObject({
      sorted: true,
      defaultOption: 'Fig',
      typing: true,
    });
    expect(BuiltFields.parse({ ...dropdown, several: true })).toBeNull();
    expect(BuiltFields.parse({ ...dropdown, optionValues: [1] })).toBeNull();
    const list = { ...text, type: 'list', options: ['A'], several: true } as const;
    expect(BuiltFields.parse(list)).toEqual(list);
    expect(BuiltFields.parse({ ...list, typing: true })).toBeNull();
  });

  it('reads a default option no longer offered as none, and stored values short as the shown names', () => {
    const list = {
      ...text,
      type: 'list',
      options: ['A', 'B'],
      optionValues: ['a'],
      defaultOption: 'C',
    } as const;
    expect(BuiltFields.optionProperties(list).defaultOption).toBe('');
    expect(BuiltFields.choices(list)).toEqual([
      { text: 'A', value: 'a' },
      { text: 'B', value: 'B' },
    ]);
  });

  it('carries a dropdown’s options, stored values and default to a list, but its typing', () => {
    const dropdown = {
      ...text,
      type: 'dropdown',
      options: ['A', 'B'],
      optionValues: ['a', 'b'],
      defaultOption: 'B',
      typing: true,
    } as const;
    expect(BuiltFields.retyped(dropdown, 'list')).toEqual({
      ...text,
      type: 'list',
      options: ['A', 'B'],
      optionValues: ['a', 'b'],
      defaultOption: 'B',
    });
  });

  it('carries the Options a new type has too, and drops the rest', () => {
    const field = { ...text, alignment: 'right', defaultValue: 'Ada', multiLine: true } as const;
    expect(BuiltFields.retyped(field, 'date')).toEqual({
      ...text,
      type: 'date',
      alignment: 'right',
      defaultValue: 'Ada',
    });
  });

  it('sets what changes and unsets what returns to the new field’s Options', () => {
    const field = { ...text, limit: 8, comb: true } as const;
    expect(BuiltFields.delta(field, { limit: 0, comb: false, alignment: 'centre' })).toEqual({
      set: { alignment: 'centre' },
      unset: ['limit', 'comb'],
    });
  });
});
