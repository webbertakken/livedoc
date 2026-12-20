// docs/specs/035-pdf-documents/building-fields.md "Properties": Validate and Calculate, "In the file", "Errors";
// live-editing-and-storage.md "The layout": a range and a calculation, read within their limits, a formula checked as
// typed, and written as Acrobat's calls.
import { describe, expect, it } from 'vitest';
import { BuiltFields, type BuiltField } from './built-field';
import {
  BuiltFieldCalculations,
  FORMULA_SELF_COPY,
  FORMULA_UNREAD_COPY,
  formulaAbsentCopy,
} from './built-field-calculation';
import { FieldBehaviour } from './field-scripts';
import { PageName } from './page-name';

const text: BuiltField = {
  type: 'text',
  name: 'Total',
  page: PageName.ofObject(1),
  rect: [72, 700, 272, 724],
  added: 1,
};

describe('a built field’s Validate and Calculate', () => {
  it('keeps a range and a calculation through the entry', () => {
    for (const more of [
      { range: { least: 1, most: null } },
      { range: { least: -5, most: 5 } },
      { calculation: { kind: 'simple', fn: 'SUM', fields: ['A', 'B'] } },
      { calculation: { kind: 'formula', formula: '(Price * Qty) - Discount' } },
    ] as const) {
      const field = { ...text, ...more };
      expect(BuiltFields.parse(BuiltFields.written(field))).toEqual(field);
    }
  });

  it('reads none unbounded, reversed, malformed, or whose formula does not read', () => {
    for (const more of [
      { range: { least: null, most: null } },
      { range: { least: 5, most: 1 } },
      { range: { least: Number.NaN, most: 1 } },
      { calculation: { kind: 'simple', fn: 'MEDIAN', fields: ['A'] } },
      { calculation: { kind: 'simple', fn: 'SUM', fields: [] } },
      { calculation: { kind: 'formula', formula: 'A +' } },
      { calculation: { kind: 'formula', formula: 'A EVCALC B' } },
      { calculation: { kind: 'formula', formula: 'x'.repeat(2_001) } },
    ])
      expect(BuiltFields.parse({ ...text, ...more })).toBeNull();
    expect(BuiltFields.parse({ ...text, type: 'date', range: { least: 1, most: 2 } })).toBeNull();
  });

  it('checks a formula typed: it reads, names no absent field, and not its own', () => {
    const known = new Set(['Price', 'Qty', 'Total']);
    expect(BuiltFieldCalculations.checkFormula('Price * Qty', 'Total', known)).toEqual({
      ok: true,
      names: ['Price', 'Qty'],
    });
    expect(BuiltFieldCalculations.checkFormula('Price *', 'Total', known)).toEqual({
      ok: false,
      copy: FORMULA_UNREAD_COPY,
    });
    expect(BuiltFieldCalculations.checkFormula('Total + 1', 'Total', known)).toEqual({
      ok: false,
      copy: FORMULA_SELF_COPY,
    });
    expect(BuiltFieldCalculations.checkFormula('totl + 1', 'Total', known)).toEqual({
      ok: false,
      copy: formulaAbsentCopy('totl'),
    });
  });

  it('is written as Acrobat’s calls, which LiveDoc reads again as understood', () => {
    const range = BuiltFieldCalculations.rangeScript({ least: 1, most: null });
    expect(range).toBe('AFRange_Validate(true, 1, false, 0);');
    const simple = BuiltFieldCalculations.calculationScript({
      kind: 'simple',
      fn: 'AVG',
      fields: ['A', 'B c'],
    });
    expect(simple).toBe('AFSimple_Calculate("AVG", new Array("A", "B c"));');
    const formula = BuiltFieldCalculations.calculationScript({
      kind: 'formula',
      formula: '-Price * (Qty + 2)',
    });
    expect(formula).toBe(
      '/** BVCALC -Price * (Qty + 2) EVCALC **/ event.value = (-(AFMakeNumber(getField("Price").value)) * (AFMakeNumber(getField("Qty").value) + 2));',
    );
    for (const calculate of [simple, formula]) {
      const read = FieldBehaviour.read({ keystroke: '', format: '', validate: range, calculate });
      expect(read.scripted).toBe(0);
      expect(read.range).toEqual({ least: 1, most: null });
    }
  });
});
