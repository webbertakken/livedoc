// fields.md "Formats and calculations" (F11): a script is parsed, never evaluated; LiveDoc's functions follow
// Acrobat's results for the same arguments, proven by a table of cases per function; dates and numbers by the format,
// never the locale. "Errors": the reasons beside a refused value.
import { describe, expect, it } from 'vitest';
import { FieldBehaviour, type FieldScripts } from './behaviour';
import { calculate, calculateAll } from './calculate';
import { DATE_FORMATS, formatDate, isPlainDate, namedFormat, printDate, readDate } from './dates';
import { formatNumber, formatPercent, leftNumber, makeNumber } from './numbers';
import { parseCall, parseNotation } from './parse';
import { formatSpecial, leftMask, leftSpecial, maskExample } from './special';

const NOV_21 = { year: 2026, month: 10, day: 21, hours: 14, minutes: 2, seconds: 0 };
const at = (year: number, month: number, day: number, hours = 0, minutes = 0) => ({
  year,
  month,
  day,
  hours,
  minutes,
  seconds: 0,
});

describe('parseCall', () => {
  it.each([
    ['AFNumber_Format(2, 0, 0, 0, "€", true);', 'AFNumber_Format', [2, 0, 0, 0, '€', true]],
    ["AFDate_FormatEx('dd/mm/yyyy')", 'AFDate_FormatEx', ['dd/mm/yyyy']],
    ['AFRange_Validate(true, -1.5, false, .5);', 'AFRange_Validate', [true, -1.5, false, 0.5]],
    [
      'AFSimple_Calculate("SUM", new Array ("Qty", "Price"));',
      'AFSimple_Calculate',
      ['SUM', ['Qty', 'Price']],
    ],
    ['AFSimple_Calculate("MAX", ["a"])', 'AFSimple_Calculate', ['MAX', ['a']]],
    ['AFSpecial_KeystrokeEx("99\\"9\\u0041")', 'AFSpecial_KeystrokeEx', ['99"9A']],
    ['  AFTime_Format(0)  \n', 'AFTime_Format', [0]],
    ['f()', 'f', []],
  ])('reads %s as one call with literal arguments', (script, name, args) => {
    expect(parseCall(script)).toEqual({ name, args });
  });

  it.each([
    'AFNumber_Format(2); app.alert(1)',
    'AFNumber_Format(2+1)',
    'AFNumber_Format(event.value)',
    'AFNumber_Format(foo)',
    'AFNumber_Format(2',
    'AFDate_FormatEx("dd/mm/yyyy)',
    'if (x) AFNumber_Format(2)',
    'AFSimple_Calculate("SUM", new Array(1, 2))',
    '',
    `AFNumber_Format(${'1,'.repeat(3000)}1)`,
  ])('understands nothing else: %s', (script) => {
    expect(parseCall(script)).toBeNull();
  });
});

describe('parseNotation', () => {
  it('reads the notation between Acrobat’s markers, the script around it ignored', () => {
    expect(
      parseNotation('/*** BVCALC (Qty * Price) - -2 EVCALC ***/ event.value = AFMakeNumber(1);'),
    ).toEqual({
      kind: 'operation',
      operator: '-',
      left: {
        kind: 'operation',
        operator: '*',
        left: { kind: 'field', name: 'Qty' },
        right: { kind: 'field', name: 'Price' },
      },
      right: { kind: 'negative', of: { kind: 'number', value: 2 } },
    });
  });

  it('reads a name with an escaped space, and a dotted name', () => {
    expect(parseNotation('BVCALC Line\\ 1 + order.total EVCALC')).toEqual({
      kind: 'operation',
      operator: '+',
      left: { kind: 'field', name: 'Line 1' },
      right: { kind: 'field', name: 'order.total' },
    });
  });

  it.each([
    'event.value = 1',
    'BVCALC a + EVCALC',
    'BVCALC (a EVCALC',
    `BVCALC ${'('.repeat(40)}a${')'.repeat(40)} EVCALC`,
  ])('understands nothing else: %s', (script) => {
    expect(parseNotation(script)).toBeNull();
  });
});

describe('AFNumber_Format', () => {
  it.each([
    ['1234.5', 2, 0, 0, '', false, '1,234.50'],
    ['1234.5', 2, 1, 0, '', false, '1234.50'],
    ['1234.5', 2, 2, 0, '', false, '1.234,50'],
    ['1234.5', 2, 3, 0, '', false, '1234,50'],
    ['1234.5', 2, 4, 0, '', false, "1'234.50"],
    ['1234567.891', 0, 0, 0, '', false, '1,234,568'],
    ['-1234.5', 2, 0, 0, '', false, '-1,234.50'],
    // Red is not drawn: its minus stays.
    ['-1234.5', 2, 0, 1, '', false, '-1,234.50'],
    ['-1234.5', 2, 0, 2, '', false, '(1,234.50)'],
    ['-1234.5', 2, 0, 3, '', false, '(1,234.50)'],
    ['1234.5', 2, 0, 0, '$', true, '$1,234.50'],
    ['-1234.5', 2, 0, 0, '$', true, '-$1,234.50'],
    ['-1234.5', 2, 0, 2, '$', true, '($1,234.50)'],
    ['1234.5', 2, 2, 0, ' €', false, '1.234,50 €'],
    ['-0.004', 2, 0, 0, '', false, '0.00'],
    [' 3,5 ', 1, 0, 0, '', false, '3.5'],
    ['abc', 2, 0, 0, '', false, ''],
  ] as const)(
    'writes %s (%i decimals, style %i, negative %i, %s first %s) as %s',
    (value, dec, sep, neg, cur, first, out) => {
      expect(formatNumber(value, dec, sep, neg, cur, first)).toBe(out);
    },
  );
});

describe('AFPercent_Format', () => {
  it.each([
    ['0.256', 1, 0, false, '25.6%'],
    ['12.5', 0, 0, false, '1,250%'],
    ['0.256', 1, 2, false, '25,6%'],
    ['0.256', 1, 0, true, '%25.6'],
    ['x', 1, 0, false, '%'],
  ] as const)('writes %s as %s', (value, dec, sep, first, out) => {
    expect(formatPercent(value, dec, sep, first)).toBe(out);
  });
});

describe('AFNumber_Keystroke as a value is left', () => {
  it.each([
    ['12.5', 0, '12.5'],
    ['+3.', 0, '+3.'],
    ['.5', 1, '.5'],
    ['12,5', 2, '12.5'],
    ['-,5', 3, '-0.5'],
    ['', 0, ''],
    ['12,5', 0, null],
    ['1,234', 0, null],
    ['12.5', 2, null],
    ['1e5', 0, null],
    ['twelve', 0, null],
  ] as const)('holds %s (style %i) as %s', (value, sep, out) => {
    expect(leftNumber(value, sep)).toBe(out);
  });

  it('reads a value as a number as Acrobat does', () => {
    expect(makeNumber(' 3,5 ')).toBe(3.5);
    expect(makeNumber('Infinity')).toBeNull();
    expect(makeNumber('')).toBeNull();
  });
});

describe('dates written and read by the format', () => {
  it.each([
    ['dd/mm/yyyy', '21/11/2026'],
    ['m/d/yy', '11/21/26'],
    ['mmm d, yyyy', 'Nov 21, 2026'],
    ['mmmm d, yyyy', 'November 21, 2026'],
    ['dddd d mmmm', 'Saturday 21 November'],
    ['yy-mm-dd', '26-11-21'],
    ['HH:MM', '14:02'],
    ['h:MM tt', '2:02 pm'],
    ['hh:MM:ss t', '02:02:00 p'],
    ['d \\de mmmm', '21 de November'],
  ])('writes 21 November 2026, 14:02 in %s as %s', (format, out) => {
    expect(printDate(format, NOV_21)).toBe(out);
  });

  it.each([
    ['dd/mm/yyyy', '21/11/2026', at(2026, 10, 21)],
    ['mm/dd/yy', '11/21/26', at(2026, 10, 21)],
    ['mmm d, yyyy', 'Nov 21, 2026', at(2026, 10, 21)],
    ['mmmm d, yyyy', 'November 21, 2026', at(2026, 10, 21)],
    ['h:MM tt', '2:02 pm', at(2000, 0, 1, 14, 2)],
    ['h:MM tt', '12:30 am', at(2000, 0, 1, 0, 30)],
    // Not as the format writes it: its numbers in the format's order.
    ['dd/mm/yyyy', '21-11-2026', at(2026, 10, 21, 12)],
    ['dd/mm/yyyy', '21 11 98', at(1998, 10, 21, 12)],
    // A day past its month runs into the next, as Acrobat's does.
    ['dd/mm/yyyy', '31/02/2026', at(2026, 2, 3)],
  ])('reads %s %s', (format, text, parts) => {
    expect(readDate(format, text)).toEqual(parts);
  });

  it.each([
    ['dd/mm/yyyy', 'tomorrow'],
    ['dd/mm/yyyy', '45-11-2026'],
    ['dd/mm/yyyy', '21-13-2026'],
    ['HH:MM', '25.00'],
  ])('reads %s %s as no date', (format, text) => {
    expect(readDate(format, text)).toBeNull();
  });

  it('writes a value in its format where it reads as a date, else as it is', () => {
    expect(formatDate('21-11-2026', 'dd/mm/yyyy')).toBe('21/11/2026');
    expect(formatDate('nonsense', 'dd/mm/yyyy')).toBe('nonsense');
    expect(formatDate('', 'dd/mm/yyyy')).toBe('');
  });

  it('names Acrobat’s formats by their number', () => {
    expect(namedFormat(1, DATE_FORMATS)).toBe('m/d/yy');
    expect(namedFormat('dd.mm.yyyy', DATE_FORMATS)).toBe('dd.mm.yyyy');
    expect(namedFormat(99, DATE_FORMATS)).toBeNull();
  });

  it('tells a date alone from a date with a time or without a day', () => {
    expect(isPlainDate('dd/mm/yyyy')).toBe(true);
    expect(isPlainDate('mmm d, yyyy')).toBe(true);
    expect(isPlainDate('m/d/yy h:MM tt')).toBe(false);
    expect(isPlainDate('mm/yy')).toBe(false);
  });
});

describe('AFSpecial', () => {
  it.each([
    ['12345', 0, '12345'],
    ['123456789', 1, '12345-6789'],
    ['5551234567', 2, '(555) 123-4567'],
    ['555 123 4567', 2, '(555) 123-4567'],
    ['1234567', 2, '123-4567'],
    ['123456789', 3, '123-45-6789'],
    ['', 0, ''],
  ] as const)('writes %s (format %i) as %s', (value, psf, out) => {
    expect(formatSpecial(value, psf)).toBe(out);
  });

  it('writes nothing for a format it does not know', () => {
    expect(formatSpecial('1', 9)).toBeNull();
  });

  it.each([
    ['12345', 0, true],
    ['1234', 0, false],
    ['12345-6789', 1, true],
    ['123456789', 1, true],
    ['(555) 123-4567', 2, true],
    ['5551234567', 2, true],
    ['123-4567', 2, true],
    ['1234567', 2, true],
    ['12', 2, false],
    ['123-45-6789', 3, true],
    ['12a-45-6789', 3, false],
    ['', 3, true],
  ] as const)('checks %s left in format %i: %s', (value, psf, ok) => {
    expect(leftSpecial(value, psf)).toBe(ok);
  });

  it('checks an input mask, with its punctuation or without it', () => {
    expect(leftMask('AB-12', 'AA-99')).toBe(true);
    expect(leftMask('AB12', 'AA-99')).toBe(true);
    expect(leftMask('A1-12', 'AA-99')).toBe(false);
    expect(leftMask('x', 'X')).toBe(true);
    expect(leftMask('A1', 'OO')).toBe(true);
  });

  it('fills a mask as an example', () => {
    expect(maskExample('99999')).toBe('12345');
    expect(maskExample('(999) 999-9999')).toBe('(123) 456-7890');
    expect(maskExample('AA-99')).toBe('AB-12');
  });
});

describe('FieldBehaviour', () => {
  const scripts = (given: Partial<FieldScripts>): FieldScripts => ({
    keystroke: '',
    format: '',
    validate: '',
    calculate: '',
    ...given,
  });

  it('reads what each script is understood as', () => {
    expect(
      FieldBehaviour.read(
        scripts({
          format: 'AFNumber_Format(2, 0, 0, 0, "$", true);',
          keystroke: 'AFNumber_Keystroke(2, 0, 0, 0, "$", true);',
          validate: 'AFRange_Validate(true, 1, true, 100);',
          calculate: 'AFSimple_Calculate("SUM", new Array ("a", "b"));',
        }),
      ),
    ).toEqual({
      format: {
        kind: 'number',
        decimals: 2,
        sepStyle: 0,
        negStyle: 0,
        currency: '$',
        currencyFirst: true,
      },
      check: { kind: 'number', sepStyle: 0 },
      range: { least: 1, most: 100 },
      calculation: { kind: 'simple', fn: 'SUM', fields: ['a', 'b'] },
      scripted: 0,
    });
  });

  it('counts each script it does not understand, and does nothing with it', () => {
    const read = FieldBehaviour.read(
      scripts({
        format: 'event.value = event.value.toUpperCase();',
        keystroke: 'AFNumber_Keystroke("two")',
        validate: 'app.alert(1)',
        calculate: 'AFSimple_Calculate("MEDIAN", "a")',
      }),
    );
    expect(read).toEqual({ ...FieldBehaviour.none(), scripted: 4 });
    expect(FieldBehaviour.shown(read, 'kept')).toBe('kept');
  });

  it('reads Acrobat’s numbered date and time formats, and a list of fields as text', () => {
    const read = FieldBehaviour.read(
      scripts({
        format: 'AFDate_Format(1)',
        keystroke: 'AFTime_Keystroke(1)',
        calculate: 'AFSimple_Calculate("AVG", "a, b")',
      }),
    );
    expect(read.format).toEqual({ kind: 'date', format: 'm/d/yy' });
    expect(read.check).toEqual({ kind: 'time', format: 'h:MM tt' });
    expect(read.calculation).toEqual({ kind: 'simple', fn: 'AVG', fields: ['a', 'b'] });
  });

  it('shows a value in its format', () => {
    const money = FieldBehaviour.read(
      scripts({ format: 'AFNumber_Format(2, 0, 0, 0, "$", true)' }),
    );
    expect(FieldBehaviour.shown(money, '1234.5')).toBe('$1,234.50');
    const zip = FieldBehaviour.read(scripts({ format: 'AFSpecial_Format(1)' }));
    expect(FieldBehaviour.shown(zip, '123456789')).toBe('12345-6789');
    const date = FieldBehaviour.read(scripts({ format: 'AFDate_FormatEx("dd/mm/yyyy")' }));
    expect(FieldBehaviour.shown(date, '21-11-2026')).toBe('21/11/2026');
    expect(FieldBehaviour.plainDate(date)).toBe('dd/mm/yyyy');
  });

  it.each([
    [{ keystroke: 'AFNumber_Keystroke(2, 0, 0, 0, "", true)' }, 'abc', 'format', 'Enter a number.'],
    [
      { keystroke: 'AFDate_KeystrokeEx("dd/mm/yyyy")' },
      'soon',
      'format',
      'Enter a date like 21/11/2026.',
    ],
    [{ keystroke: 'AFTime_KeystrokeEx("HH:MM")' }, 'noon', 'format', 'Enter a time like 14:02.'],
    [{ keystroke: 'AFSpecial_Keystroke(0)' }, '123', 'format', 'Enter a value like 12345.'],
    [
      { keystroke: 'AFSpecial_KeystrokeEx("AA-99")' },
      '12-AB',
      'format',
      'Enter a value like AB-12.',
    ],
    [
      { validate: 'AFRange_Validate(true, 1, true, 100)' },
      '150',
      'validate',
      'Enter a number from 1 to 100.',
    ],
    [
      { validate: 'AFRange_Validate(true, 1, false, 0)' },
      '0',
      'validate',
      'Enter a number of at least 1.',
    ],
    [
      { validate: 'AFRange_Validate(false, 0, true, 100)' },
      '101',
      'validate',
      'Enter a number of at most 100.',
    ],
  ] as const)('refuses a value left that %j does not take', (given, value, reason, message) => {
    expect(FieldBehaviour.left(FieldBehaviour.read(scripts(given)), value)).toEqual({
      ok: false,
      reason,
      message,
    });
  });

  it('holds a value left that it takes: a comma style’s number with a point, an empty value as it is', () => {
    const comma = FieldBehaviour.read(
      scripts({
        keystroke: 'AFNumber_Keystroke(2, 2, 0, 0, "", true)',
        validate: 'AFRange_Validate(true, 1, true, 100)',
      }),
    );
    expect(FieldBehaviour.left(comma, '12,5')).toEqual({ ok: true, value: '12.5' });
    expect(FieldBehaviour.left(comma, '')).toEqual({ ok: true, value: '' });
    expect(FieldBehaviour.left(FieldBehaviour.none(), 'anything')).toEqual({
      ok: true,
      value: 'anything',
    });
  });
});

describe('calculations', () => {
  const values = new Map<string, readonly string[]>([
    ['a', ['1']],
    ['b', ['2.5']],
    ['c', ['not a number']],
    ['items.0', ['0.1']],
    ['items.1', ['0.2']],
  ]);
  const valuesOf = (name: string) => {
    const found = [...values].filter(([full]) => full === name || full.startsWith(`${name}.`));
    return found.length === 0 ? null : found.flatMap(([, v]) => v);
  };

  it.each([
    ['SUM', ['a', 'b'], '3.5'],
    ['PRD', ['a', 'b'], '2.5'],
    ['AVG', ['a', 'b'], '1.75'],
    ['MIN', ['a', 'b'], '1'],
    ['MAX', ['a', 'b'], '2.5'],
    // What is no number counts as 0; a parent names every field under it; six decimals.
    ['SUM', ['a', 'c'], '1'],
    ['SUM', ['items'], '0.3'],
    ['SUM', [], '0'],
  ] as const)('AFSimple_Calculate %s of %j is %s', (fn, fields, out) => {
    expect(calculate({ kind: 'simple', fn, fields }, valuesOf)).toEqual({ ok: true, value: out });
  });

  it('reckons nothing where a field named is absent', () => {
    expect(calculate({ kind: 'simple', fn: 'SUM', fields: ['a', 'gone'] }, valuesOf)).toEqual({
      ok: false,
      reason: 'absent-field',
    });
  });

  it('reckons the simplified field notation, refusing what is no finite number', () => {
    const notation = (text: string) =>
      ({ kind: 'notation', notation: parseNotation(`BVCALC ${text} EVCALC`)! }) as const;
    expect(calculate(notation('(a + b) * 2'), valuesOf)).toEqual({ ok: true, value: '7' });
    expect(calculate(notation('a / 0'), valuesOf)).toEqual({ ok: false, reason: 'not-a-number' });
    expect(calculate(notation('gone + 1'), valuesOf)).toEqual({
      ok: false,
      reason: 'absent-field',
    });
  });

  it('runs every calculation in order, each reading the ones before it', () => {
    const { reckoned, skipped } = calculateAll(
      [
        { name: 'subtotal', calculation: { kind: 'simple', fn: 'SUM', fields: ['a', 'b'] } },
        {
          name: 'total',
          calculation: { kind: 'notation', notation: parseNotation('BVCALC subtotal * 2 EVCALC')! },
        },
        { name: 'broken', calculation: { kind: 'simple', fn: 'SUM', fields: ['gone'] } },
      ],
      values,
    );
    expect([...reckoned]).toEqual([
      ['subtotal', '3.5'],
      ['total', '7'],
    ]);
    expect(skipped).toEqual(['absent-field']);
  });
});

describe('an input mask written as the format too, as Acrobat’s dialog writes it', () => {
  it('is understood, and shows a value as typed', () => {
    const behaviour = FieldBehaviour.read({
      keystroke: 'AFSpecial_KeystrokeEx("AA-99");',
      format: 'AFSpecial_KeystrokeEx("AA-99");',
      validate: '',
      calculate: '',
    });
    expect(behaviour.scripted).toBe(0);
    expect(behaviour.format).toEqual({ kind: 'mask', mask: 'AA-99' });
    expect(FieldBehaviour.shown(behaviour, 'AB-12')).toBe('AB-12');
  });
});
