// docs/specs/035-pdf-documents/building-fields.md "Properties": Format, "In the file"; live-editing-and-storage.md
// "The layout": a text field's Format and a date field's pattern, read within the choices offered, written as the
// calls Acrobat's dialog writes.
import { describe, expect, it } from 'vitest';
import { BuiltFields, type BuiltField } from './built-field';
import { BUILT_FIELD_FORMAT_STARTS, BuiltFieldFormats } from './built-field-format';
import { PageName } from './page-name';

const text: BuiltField = {
  type: 'text',
  name: 'Price',
  page: PageName.ofObject(1),
  rect: [72, 700, 272, 724],
  added: 1,
};

describe('a built field’s Format', () => {
  it('keeps each kind’s first format through the entry', () => {
    for (const format of Object.values(BUILT_FIELD_FORMAT_STARTS)) {
      const field = { ...text, format };
      expect(BuiltFields.parse(BuiltFields.written(field))).toEqual(field);
    }
  });

  it('reads none outside the choices offered, or with a key too many', () => {
    for (const format of [
      {
        kind: 'number',
        decimals: 11,
        separator: 0,
        negatives: 0,
        currency: '',
        currencyFirst: true,
      },
      {
        kind: 'number',
        decimals: 2,
        separator: 5,
        negatives: 0,
        currency: '',
        currencyFirst: true,
      },
      {
        kind: 'number',
        decimals: 2,
        separator: 0,
        negatives: 1,
        currency: '',
        currencyFirst: true,
      },
      {
        kind: 'number',
        decimals: 2,
        separator: 0,
        negatives: 0,
        currency: 'DM',
        currencyFirst: true,
      },
      { kind: 'percent', decimals: 2, separator: 0, extra: 1 },
      { kind: 'time', pattern: 'HH' },
      { kind: 'special', special: 'postcode' },
      { kind: 'mask', mask: '' },
      { kind: 'date', pattern: 'yyyy-mm-dd' },
    ])
      expect(BuiltFields.parse({ ...text, format })).toBeNull();
    expect(
      BuiltFields.parse({ ...text, type: 'date', format: BUILT_FIELD_FORMAT_STARTS.time }),
    ).toBeNull();
  });

  it('holds a date field’s pattern but the new one’s', () => {
    const date = { ...text, type: 'date' } as const;
    expect(BuiltFields.datePattern(date)).toBe('yyyy-mm-dd');
    expect(BuiltFields.parse({ ...date, datePattern: 'dd.mm.yyyy' })).toEqual({
      ...date,
      datePattern: 'dd.mm.yyyy',
    });
    expect(BuiltFields.parse({ ...date, datePattern: 'yyyy-mm-dd' })).toBeNull();
    expect(BuiltFields.parse({ ...date, datePattern: 'yy' })).toBeNull();
  });

  it('is written as Acrobat’s format and keystroke calls', () => {
    expect(
      BuiltFieldFormats.scripts({
        kind: 'number',
        decimals: 0,
        separator: 1,
        negatives: 2,
        currency: '$',
        currencyFirst: false,
      }),
    ).toEqual({
      format: 'AFNumber_Format(0, 1, 2, 0, "$", false);',
      keystroke: 'AFNumber_Keystroke(0, 1, 2, 0, "$", false);',
    });
    expect(BuiltFieldFormats.scripts({ kind: 'percent', decimals: 1, separator: 3 })).toEqual({
      format: 'AFPercent_Format(1, 3);',
      keystroke: 'AFPercent_Keystroke(1, 3);',
    });
    expect(BuiltFieldFormats.scripts({ kind: 'time', pattern: 'h:MM tt' }).format).toBe(
      'AFTime_FormatEx("h:MM tt");',
    );
    expect(BuiltFieldFormats.scripts({ kind: 'special', special: 'phone' })).toEqual({
      format: 'AFSpecial_Format(2);',
      keystroke: 'AFSpecial_Keystroke(2);',
    });
    expect(BuiltFieldFormats.scripts({ kind: 'mask', mask: 'A"9' }).keystroke).toBe(
      'AFSpecial_KeystrokeEx("A\\"9");',
    );
    expect(BuiltFieldFormats.dateScripts('dd/mm/yyyy').keystroke).toBe(
      'AFDate_KeystrokeEx("dd/mm/yyyy");',
    );
  });

  it('is dropped by a type change', () => {
    expect(
      BuiltFields.retyped({ ...text, format: BUILT_FIELD_FORMAT_STARTS.time }, 'date'),
    ).toEqual({
      ...text,
      type: 'date',
    });
  });
});
