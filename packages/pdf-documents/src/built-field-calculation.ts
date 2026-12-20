// A built text field's Validate and Calculate (docs/specs/035-pdf-documents/building-fields.md "Properties"; "In the
// file"; live-editing-and-storage.md "The layout"): a range of at least, at most or both, and a calculation, the
// simple function of fields named or a simple formula; each read within its limits and written as the calls
// Acrobat's dialogs write, which LiveDoc recognises again (fields.md "Formats and calculations"). Pure.
import type { SimpleFunction } from './field-scripts';
import { parseNotation, type Notation } from './field-scripts/parse';
import { isRecord } from './header-footer';
import { PDF_FIELD_NAME_MAX_CHARS, PDF_FIELD_OPTIONS_MAX, PDF_FORMULA_MAX_CHARS } from './limits';

/** A range: at least `least`, at most `most`; null for no bound, never both. */
export type BuiltFieldRange = { readonly least: number | null; readonly most: number | null };

/** The simple functions offered, as Acrobat names them. */
export const BUILT_FIELD_SIMPLE_FUNCTIONS: readonly SimpleFunction[] = [
  'SUM',
  'PRD',
  'AVG',
  'MIN',
  'MAX',
];

export type BuiltFieldCalculation =
  | {
      readonly kind: 'simple';
      readonly fn: SimpleFunction;
      readonly fields: readonly string[];
    }
  | { readonly kind: 'formula'; readonly formula: string };

/** Why a formula typed was refused (building-fields.md "Errors"). */
export const FORMULA_UNREAD_COPY = 'Use field names, numbers and + - * / ( ).';
export const FORMULA_SELF_COPY = 'This calculation uses its own field.';
export const formulaAbsentCopy = (name: string): string => `There is no field called '${name}'.`;

const isBound = (value: unknown): value is number | null =>
  value === null || (typeof value === 'number' && Number.isFinite(value));

const isFieldName = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= PDF_FIELD_NAME_MAX_CHARS;

/** A formula as notation, read as Acrobat's markers carry it; null where it does not read. */
const notationOf = (formula: string): Notation | null =>
  formula.length > 0 && formula.length <= PDF_FORMULA_MAX_CHARS && !/[BE]VCALC/.test(formula)
    ? parseNotation(`BVCALC ${formula} EVCALC`)
    : null;

/** The field names a notation reads, each once, in order. */
function namesOf(notation: Notation, into: string[] = []): string[] {
  switch (notation.kind) {
    case 'field':
      if (!into.includes(notation.name)) into.push(notation.name);
      return into;
    case 'operation':
      namesOf(notation.left, into);
      return namesOf(notation.right, into);
    case 'negative':
      return namesOf(notation.of, into);
    default:
      return into;
  }
}

/** A notation as the script that computes it, each name read as a number (`AFMakeNumber`). */
function scriptOf(notation: Notation): string {
  switch (notation.kind) {
    case 'number':
      return String(notation.value);
    case 'field':
      return `AFMakeNumber(getField(${JSON.stringify(notation.name)}).value)`;
    case 'negative':
      return `-(${scriptOf(notation.of)})`;
    case 'operation':
      return `(${scriptOf(notation.left)} ${notation.operator} ${scriptOf(notation.right)})`;
  }
}

export type FormulaCheck =
  | { readonly ok: true; readonly names: readonly string[] }
  | { readonly ok: false; readonly copy: string };

export const BuiltFieldCalculations = {
  /** A range as its entry holds it; null where it is malformed, unbounded or reversed. */
  parseRange: (value: unknown): BuiltFieldRange | null => {
    if (!isRecord(value) || Object.keys(value).length !== 2) return null;
    const { least, most } = value;
    if (!isBound(least) || !isBound(most) || (least === null && most === null)) return null;
    if (least !== null && most !== null && least > most) return null;
    return { least, most };
  },
  /** A calculation as its entry holds it; null where it is malformed, names none, or its formula does not read. */
  parse: (value: unknown): BuiltFieldCalculation | null => {
    if (!isRecord(value)) return null;
    if (value.kind === 'simple') {
      const { fn, fields } = value;
      return Object.keys(value).length === 3 &&
        BUILT_FIELD_SIMPLE_FUNCTIONS.includes(fn as SimpleFunction) &&
        Array.isArray(fields) &&
        fields.length > 0 &&
        fields.length <= PDF_FIELD_OPTIONS_MAX &&
        fields.every(isFieldName)
        ? { kind: 'simple', fn: fn as SimpleFunction, fields: [...fields] }
        : null;
    }
    if (value.kind === 'formula')
      return Object.keys(value).length === 2 &&
        typeof value.formula === 'string' &&
        notationOf(value.formula)
        ? { kind: 'formula', formula: value.formula }
        : null;
    return null;
  },
  /**
   * A formula typed for field `own`, among the fields `known` by full name: the names it reads, or why it is refused
   * (it does not read, names an absent field, or reads its own).
   */
  checkFormula: (formula: string, own: string, known: ReadonlySet<string>): FormulaCheck => {
    const notation = notationOf(formula.trim());
    if (!notation) return { ok: false, copy: FORMULA_UNREAD_COPY };
    const names = namesOf(notation);
    if (names.includes(own)) return { ok: false, copy: FORMULA_SELF_COPY };
    const absent = names.find((name) => !known.has(name));
    return absent ? { ok: false, copy: formulaAbsentCopy(absent) } : { ok: true, names };
  },
  /** A range as the validation Acrobat's dialog writes: `AFRange_Validate`, a bound absent as `false, 0`. */
  rangeScript: ({ least, most }: BuiltFieldRange): string =>
    `AFRange_Validate(${least !== null}, ${least ?? 0}, ${most !== null}, ${most ?? 0});`,
  /** A calculation as Acrobat writes it: `AFSimple_Calculate`, or a formula between its markers and its script. */
  calculationScript: (calculation: BuiltFieldCalculation): string => {
    if (calculation.kind === 'simple')
      return `AFSimple_Calculate(${JSON.stringify(calculation.fn)}, new Array(${calculation.fields
        .map((name) => JSON.stringify(name))
        .join(', ')}));`;
    const notation = notationOf(calculation.formula)!;
    return `/** BVCALC ${calculation.formula} EVCALC **/ event.value = ${scriptOf(notation)};`;
  },
} as const;
