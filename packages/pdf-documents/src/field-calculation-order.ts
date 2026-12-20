// A form's calculation order as set while fields are built (docs/specs/035-pdf-documents/building-fields.md "Tab
// order and calculation order"): the `document` root's entry `calculationOrder`, every calculated field's full name in
// the order it calculates. The names set come first; then the file's own order and the fields built here, as built;
// where the file gives no order, the form's order, the fields built among it. A reader calculates in the order resolved, and the list shows
// it; a calculation reading a field calculated later is flagged.
import { BuiltFields } from './built-field';
import type { FieldCalculation } from './field-scripts/behaviour';
import type { Notation } from './field-scripts/parse';
import { PDF_MAX_FIELDS } from './limits';

/** The `document` root's entry the order set is held under. */
export const CALCULATION_ORDER_ENTRY = 'calculationOrder';

/**
 * The order the calculations are asked to run in: `names` first, each once; with `othersAfter`, every other field of
 * the form after them, in the form's order. Null asks the form's order alone, the file giving none.
 */
export type CalculationOrderAsked = {
  readonly names: readonly string[];
  readonly othersAfter: boolean;
};

/** A calculated field by its full name, with its calculation. */
export type CalculatedField = { readonly name: string; readonly calculation: FieldCalculation };

/** A row moved up or down the order. */
export type CalculationMove = 'up' | 'down';

const unique = (names: readonly string[]): string[] => [...new Set(names)];

/** The names a notation reads, each once, in order. */
function namesIn(notation: Notation, into: string[]): string[] {
  switch (notation.kind) {
    case 'field':
      if (!into.includes(notation.name)) into.push(notation.name);
      return into;
    case 'operation':
      namesIn(notation.left, into);
      return namesIn(notation.right, into);
    case 'negative':
      return namesIn(notation.of, into);
    default:
      return into;
  }
}

/** The names a calculation reads, each once, in order. */
const readsOf = (calculation: FieldCalculation): string[] =>
  calculation.kind === 'simple' ? unique(calculation.fields) : namesIn(calculation.notation, []);

/** Whether reading `read` reads the field `name`: the field itself or one under it (fields.md "Formats"). */
const reaches = (read: string, name: string): boolean =>
  name === read || name.startsWith(`${read}.`);

export const FieldCalculationOrder = {
  /** The order set as its entry holds it: 1 to PDF_MAX_FIELDS full names, none twice; null where malformed. */
  parse: (value: unknown): readonly string[] | null => {
    if (typeof value !== 'object' || value === null || !('order' in value)) return null;
    const { order } = value;
    if (!Array.isArray(order) || order.length === 0 || order.length > PDF_MAX_FIELDS) return null;
    if (!order.every(BuiltFields.isName) || new Set(order).size !== order.length) return null;
    return order;
  },

  /** The entry an order set is written as. */
  entry: (order: readonly string[]): { order: string[] } => ({ order: [...order] }),

  /**
   * The order asked from the file's own (`file`, null where it gives none), the calculated fields built here as built,
   * and the order set (null where none is).
   */
  asked: (
    file: readonly string[] | null,
    built: readonly string[],
    set: readonly string[] | null,
  ): CalculationOrderAsked | null => {
    if (!file) return set ? { names: unique(set), othersAfter: true } : null;
    return { names: unique([...(set ?? []), ...file, ...built]), othersAfter: false };
  },

  /** The names in the order they run, from the order asked and the form's names in its order. */
  resolve: (asked: CalculationOrderAsked | null, form: readonly string[]): string[] => {
    if (!asked) return [...form];
    const names = unique(asked.names);
    if (!asked.othersAfter) return names;
    const named = new Set(names);
    return [...names, ...form.filter((name) => !named.has(name))];
  },

  /** The calculated fields among `fields`, in the `order` resolved, each once; a name calculating nothing passed over. */
  calculated: (
    fields: readonly { readonly name: string; readonly calculation: FieldCalculation | null }[],
    order: readonly string[],
  ): string[] => {
    const calculated = new Set(
      fields.flatMap(({ name, calculation }) => (calculation ? [name] : [])),
    );
    return unique(order).filter((name) => calculated.has(name));
  },

  /** `order` with `name` moved one place `way`; null where it stands at that end or is not in it. */
  moved: (order: readonly string[], name: string, way: CalculationMove): string[] | null => {
    const at = order.indexOf(name);
    const to = way === 'up' ? at - 1 : at + 1;
    if (at < 0 || to < 0 || to >= order.length) return null;
    const next = [...order];
    next[at] = order[to]!;
    next[to] = name;
    return next;
  },

  /**
   * Each field in `order` whose calculation reads a field calculated later in it, by the first such field: the field
   * itself or one under the name read.
   */
  readsLater: (
    order: readonly string[],
    calculationOf: (name: string) => FieldCalculation | null | undefined,
  ): ReadonlyMap<string, string> => {
    const flagged = new Map<string, string>();
    order.forEach((name, at) => {
      const calculation = calculationOf(name);
      if (!calculation) return;
      const later = order.slice(at + 1);
      for (const read of readsOf(calculation)) {
        const found = later.find((each) => reaches(read, each));
        if (found) {
          flagged.set(name, found);
          return;
        }
      }
    });
    return flagged;
  },
} as const;
