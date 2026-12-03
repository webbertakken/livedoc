// A form's calculations (docs/specs/035-pdf-documents/fields.md "Formats and calculations", "Together"): each
// calculated field's value from the values shown, by LiveDoc's own `AFSimple_Calculate` and simplified field
// notation, run in the calculation order so a total of totals reads the totals just reckoned. Every reader reckons the
// same values the same way; nothing reckoned is a live change.
import type { FieldCalculation } from './behaviour';
import { makeNumber } from './numbers';
import type { Notation } from './parse';

/** Why a calculation left its field as it was. */
export type CalculationSkipped = 'absent-field' | 'not-a-number';

export type CalculationResult =
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly reason: CalculationSkipped };

/** The values of a field and of every field under it, by full name; null where the form has no such field. */
export type ValuesOf = (name: string) => readonly string[] | null;

/** `AFSimple_Calculate` rounds its answer to six decimals. */
const SIMPLE_ROUNDING = 1e6;

const ABSENT = Symbol('absent');

function reckon(notation: Notation, valuesOf: ValuesOf): number | typeof ABSENT {
  switch (notation.kind) {
    case 'number':
      return notation.value;
    case 'field': {
      const values = valuesOf(notation.name);
      if (values === null) return ABSENT;
      return makeNumber(values[0] ?? '') ?? 0;
    }
    case 'negative': {
      const of = reckon(notation.of, valuesOf);
      return of === ABSENT ? ABSENT : -of;
    }
    default: {
      const left = reckon(notation.left, valuesOf);
      const right = reckon(notation.right, valuesOf);
      if (left === ABSENT || right === ABSENT) return ABSENT;
      switch (notation.operator) {
        case '+':
          return left + right;
        case '-':
          return left - right;
        case '*':
          return left * right;
        default:
          return left / right;
      }
    }
  }
}

/** One calculation's value from the values `valuesOf` reads. */
export function calculate(calculation: FieldCalculation, valuesOf: ValuesOf): CalculationResult {
  if (calculation.kind === 'notation') {
    const result = reckon(calculation.notation, valuesOf);
    if (result === ABSENT) return { ok: false, reason: 'absent-field' };
    return Number.isFinite(result)
      ? { ok: true, value: String(result) }
      : { ok: false, reason: 'not-a-number' };
  }
  const numbers: number[] = [];
  for (const name of calculation.fields) {
    const values = valuesOf(name);
    if (values === null) return { ok: false, reason: 'absent-field' };
    for (const value of values) numbers.push(makeNumber(value) ?? 0);
  }
  if (numbers.length === 0) return { ok: true, value: '0' };
  const result =
    calculation.fn === 'SUM'
      ? numbers.reduce((sum, n) => sum + n, 0)
      : calculation.fn === 'AVG'
        ? numbers.reduce((sum, n) => sum + n, 0) / numbers.length
        : calculation.fn === 'PRD'
          ? numbers.reduce((product, n) => product * n, 1)
          : calculation.fn === 'MIN'
            ? Math.min(...numbers)
            : Math.max(...numbers);
  if (!Number.isFinite(result)) return { ok: false, reason: 'not-a-number' };
  return { ok: true, value: String(Math.round(SIMPLE_ROUNDING * result) / SIMPLE_ROUNDING) };
}

/** A calculated field, in the calculation order. */
export type Calculated = { readonly name: string; readonly calculation: FieldCalculation };

/**
 * Every calculation run in order over `values` (each field's values by full name): each result is read by the
 * calculations after it. Answers the values reckoned, by field, and each calculation skipped with why.
 */
export function calculateAll(
  order: readonly Calculated[],
  values: ReadonlyMap<string, readonly string[]>,
): { reckoned: Map<string, string>; skipped: CalculationSkipped[] } {
  const now = new Map(values);
  const reckoned = new Map<string, string>();
  const skipped: CalculationSkipped[] = [];
  const valuesOf: ValuesOf = (name) => {
    const own = now.get(name);
    const under = [...now].filter(([full]) => full.startsWith(`${name}.`)).flatMap(([, v]) => v);
    return own === undefined && under.length === 0 ? null : [...(own ?? []), ...under];
  };
  for (const { name, calculation } of order) {
    const result = calculate(calculation, valuesOf);
    if (!result.ok) {
      skipped.push(result.reason);
      continue;
    }
    reckoned.set(name, result.value);
    now.set(name, [result.value]);
  }
  return { reckoned, skipped };
}
