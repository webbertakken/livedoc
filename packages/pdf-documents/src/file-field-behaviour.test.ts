// building-fields.md "A field of the file": Format, Validate and Calculate read from the field's own scripts, a format
// the panel cannot show kept as the file's, a script not understood kept as its tab's custom script.
import { describe, expect, it } from 'vitest';
import { FileFieldBehaviours, NO_FILE_FIELD_SCRIPTS } from './file-field-behaviour';
import { FileFieldChanges } from './file-field-change';

const scripts = (
  over: Partial<Record<'keystroke' | 'format' | 'validate' | 'calculate', string>>,
) => ({
  keystroke: '',
  format: '',
  validate: '',
  calculate: '',
  ...over,
});

describe('FileFieldBehaviours.read', () => {
  it('reads none from a field with no scripts', () => {
    expect(FileFieldBehaviours.read(scripts({}))).toEqual(NO_FILE_FIELD_SCRIPTS);
  });

  it('reads a number format on the panel’s choices, a red negative as its minus or brackets', () => {
    // "A red negative style shows as its minus or brackets, as LiveDoc draws it."
    const read = FileFieldBehaviours.read(
      scripts({
        format: 'AFNumber_Format(2, 2, 3, 0, "€", false);',
        keystroke: 'AFNumber_Keystroke(2, 2, 3, 0, "€", false);',
      }),
    );
    expect(read.format).toEqual({
      kind: 'number',
      decimals: 2,
      separator: 2,
      negatives: 2,
      currency: '€',
      currencyFirst: false,
    });
    expect(read.theFiles).toEqual({});
    expect(read.custom).toEqual({});
    expect(
      FileFieldBehaviours.read(scripts({ format: 'AFNumber_Format(0, 0, 1, 0, "", true);' }))
        .format,
    ).toMatchObject({ negatives: 0, currencyFirst: true });
    // With no currency, its side is the new format's.
    expect(
      FileFieldBehaviours.read(scripts({ format: 'AFNumber_Format(0, 0, 0, 0, "", false);' }))
        .format,
    ).toMatchObject({ currency: '', currencyFirst: true });
  });

  it('keeps a format the panel cannot show as the file’s, by its kind', () => {
    // "a currency or pattern not offered, more than 10 decimals, a percentage sign before the number, or a keystroke
    // check with no format, shows as one more choice".
    const theFiles = (over: Parameters<typeof scripts>[0]) => {
      const read = FileFieldBehaviours.read(scripts(over));
      expect(read.format).toBeNull();
      return read.theFiles;
    };
    expect(theFiles({ format: 'AFNumber_Format(2, 0, 0, 0, "Rs", true);' })).toEqual({
      format: 'Number',
    });
    expect(theFiles({ format: 'AFNumber_Format(11, 0, 0, 0, "", true);' })).toEqual({
      format: 'Number',
    });
    expect(theFiles({ format: 'AFNumber_Format(2, 0, 4, 0, "", true);' })).toEqual({
      format: 'Number',
    });
    expect(theFiles({ format: 'AFPercent_Format(2, 0, true);' })).toEqual({ format: 'Percentage' });
    expect(theFiles({ format: 'AFTime_FormatEx("HH:MM:ss.l");' })).toEqual({ format: 'Time' });
    expect(theFiles({ keystroke: 'AFNumber_Keystroke(2, 0, 0, 0, "", true);' })).toEqual({
      format: 'Number',
    });
    expect(theFiles({ format: `AFSpecial_KeystrokeEx("${'9'.repeat(256)}");` })).toEqual({
      format: 'Special',
    });
  });

  it('reads percentages, times, specials and input masks', () => {
    const format = (script: string) => FileFieldBehaviours.read(scripts({ format: script })).format;
    expect(format('AFPercent_Format(1, 4);')).toEqual({
      kind: 'percent',
      decimals: 1,
      separator: 4,
    });
    expect(format('AFTime_Format(1);')).toEqual({ kind: 'time', pattern: 'h:MM tt' });
    expect(format('AFSpecial_Format(2);')).toEqual({ kind: 'special', special: 'phone' });
    expect(format('AFSpecial_KeystrokeEx("AA-99");')).toEqual({ kind: 'mask', mask: 'AA-99' });
  });

  it('reads a date format as a date field’s, its pattern the file’s where it is not offered', () => {
    // "A text field of the file whose format is a date is a date field".
    expect(
      FileFieldBehaviours.read(scripts({ format: 'AFDate_FormatEx("dd/mm/yyyy");' })),
    ).toMatchObject({
      format: null,
      date: true,
      datePattern: 'dd/mm/yyyy',
      theFiles: {},
    });
    expect(
      FileFieldBehaviours.read(scripts({ format: 'AFDate_FormatEx("mmm d, yyyy");' })),
    ).toMatchObject({
      date: true,
      datePattern: null,
      theFiles: { datePattern: 'mmm d, yyyy' },
    });
  });

  it('reads a range, a simple calculation and a formula as written between its markers', () => {
    // "A formula shows as the file wrote it between its markers; a sum's fields as the file names them".
    const read = FileFieldBehaviours.read(
      scripts({
        validate: 'AFRange_Validate(true, 1, true, 100);',
        calculate: '/** BVCALC  (Price * Qty) + \\Tax\\ rate EVCALC **/ event.value = 0;',
      }),
    );
    expect(read.range).toEqual({ least: 1, most: 100 });
    expect(read.calculation).toEqual({ kind: 'formula', formula: '(Price * Qty) + \\Tax\\ rate' });
    expect(
      FileFieldBehaviours.read(
        scripts({ calculate: 'AFSimple_Calculate("SUM", new Array("a", "b"));' }),
      ).calculation,
    ).toEqual({ kind: 'simple', fn: 'SUM', fields: ['a', 'b'] });
  });

  it('reads a script of markers repeated without an end as custom, in linear time', () => {
    const script = 'BVCALCa'.repeat(580);
    const read = FileFieldBehaviours.read(scripts({ calculate: script }));
    expect(read.calculation).toBeNull();
    expect(read.custom).toEqual({ calculate: [script] });
  });

  it('keeps each script not understood as its tab’s custom script, as the file wrote it', () => {
    // "the format and keystroke scripts on Format, the validation on Validate, the calculation on Calculate".
    const read = FileFieldBehaviours.read(
      scripts({
        format: 'AFNumber_Format(2, 0, 0, 0, "", true);',
        keystroke: 'if (event.willCommit) app.alert("x");',
        validate: 'event.rc = event.value > 0;',
        calculate: 'event.value = this.getField("a").value * 2;',
      }),
    );
    expect(read.custom).toEqual({
      format: ['if (event.willCommit) app.alert("x");'],
      validate: ['event.rc = event.value > 0;'],
      calculate: ['event.value = this.getField("a").value * 2;'],
    });
    expect(read.format).toMatchObject({ kind: 'number' });
    expect(read.range).toBeNull();
    expect(read.calculation).toBeNull();
  });
});

describe('FileFieldChanges.scripts', () => {
  const read = FileFieldBehaviours.read(
    scripts({
      format: 'AFDate_FormatEx("dd/mm/yyyy");',
      validate: 'AFRange_Validate(true, 1, false, 0);',
      calculate: 'AFSimple_Calculate("SUM", new Array("a"));',
    }),
  );

  it('stands the changes over the file’s, None too', () => {
    expect(FileFieldChanges.scripts(read, { range: null, calculation: null })).toEqual({
      format: null,
      date: true,
      datePattern: 'dd/mm/yyyy',
      range: null,
      calculation: null,
    });
    expect(FileFieldChanges.scripts(read, { datePattern: 'yyyy-mm-dd' })).toMatchObject({
      date: true,
      datePattern: 'yyyy-mm-dd',
      range: { least: 1, most: null },
    });
    expect(FileFieldChanges.scripts(undefined, {})).toMatchObject({ format: null, date: false });
  });

  it('makes a date field a text field once its format is taken away, the format standing over its pattern', () => {
    // "Remove script takes the tab's scripts away ... the tab then None".
    expect(
      FileFieldChanges.scripts(read, { format: null, datePattern: 'yyyy-mm-dd' }),
    ).toMatchObject({
      format: null,
      date: false,
      datePattern: null,
    });
  });
});
