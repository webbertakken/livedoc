// A built field's settings by its type (docs/specs/035-pdf-documents/building-fields.md "Properties": Options and
// Format): a tick box's on value or a radio button's option, a dropdown's or a list's options, a button's action, a
// text field's Format, Validate and Calculate and a date field's pattern; each one undo step, a refusal said beside
// its control.
import {
  BUILT_FIELD_DATE_PATTERNS,
  BuiltFieldCalculations,
  BuiltFields,
  PdfChange,
  type BuiltButtonAction,
  type BuiltField,
  type BuiltFieldCalculation,
  type BuiltFieldChoice,
  type BuiltFieldRange,
  type BuiltFieldDatePattern,
  type BuiltFieldFormat,
  type BuiltFieldId,
  type FieldValue,
  type PageName,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { choicesChanges, choicesRefusal } from './pdf-field-choices';
import { onValueChanges } from './pdf-field-on-value';
import type { PdfFieldProperty } from './pdf-field-property-log';

/** A refusal, with the field it was typed for. */
export type FieldRefusal = { readonly id: BuiltFieldId; readonly copy: string };

/** A refusal said for the field it was typed for; null for none. */
type Refuse = (refusal: FieldRefusal | null) => void;

/** What a refusal says beside the selected field: nothing where it was another's. */
export const refusedFor = (refusal: FieldRefusal | null, selected: BuiltFieldId | null) =>
  refusal && refusal.id === selected ? refusal.copy : null;

export function fieldTypeSettings({
  selected,
  field,
  at,
  built,
  filled,
  write,
  changed,
  refuseOnValue,
  refuseChoices,
  refuseFormula,
  known,
}: {
  selected: BuiltFieldId | null;
  field: BuiltField | null;
  // The field's page's place in the order.
  at: number;
  built: ReadonlyMap<BuiltFieldId, BuiltField>;
  filled: readonly FieldValue[];
  write: (page: PageName, at: number, changes: readonly PdfChange[]) => boolean;
  changed: (property: PdfFieldProperty) => void;
  refuseOnValue: Refuse;
  refuseChoices: Refuse;
  refuseFormula: Refuse;
  // The full names of the document's fields, which a formula may read.
  known: ReadonlySet<string>;
}) {
  const setOnValue = (typed: string) => {
    if (!selected || !field || !('option' in field)) return;
    const check = onValueChanges(filled, selected, field, typed, built);
    if (check.kind === 'refused') {
      debugLog('[pdf] field-refused reason=on-value');
      return refuseOnValue({ id: selected, copy: check.copy });
    }
    refuseOnValue(null);
    if (check.kind === 'changes' && write(field.page, at, check.changes)) changed('option');
  };

  // A key of the field's own, set or unset on every box built with its name.
  const setShared = (key: 'format' | 'datePattern' | 'range' | 'calculation', value: unknown) => {
    if (!selected || !field) return;
    const changes = [...built].flatMap(([other, box]) =>
      other === selected || (box.name === field.name && box.type === field.type)
        ? [
            PdfChange.changeBuiltField(
              other,
              value === null ? { set: {}, unset: [key] } : { set: { [key]: value }, unset: [] },
            )!,
          ]
        : [],
    );
    if (write(field.page, at, changes)) changed(key);
  };
  const setFormat = (format: BuiltFieldFormat | null) => {
    if (field?.type !== 'text' || JSON.stringify(field.format ?? null) === JSON.stringify(format))
      return;
    setShared('format', format && { ...format });
  };
  const setDatePattern = (pattern: BuiltFieldDatePattern) => {
    if (field?.type !== 'date' || BuiltFields.datePattern(field) === pattern) return;
    setShared('datePattern', pattern === BUILT_FIELD_DATE_PATTERNS[0] ? null : pattern);
  };

  const setAction = (action: BuiltButtonAction) => {
    if (!selected || !field || field.type !== 'button') return;
    const same =
      action === 'reset'
        ? field.action === 'reset'
        : field.action !== 'reset' && field.action.page === action.page;
    if (same) return;
    const change = PdfChange.changeBuiltField(selected, {
      set: { action: action === 'reset' ? action : { ...action } },
      unset: [],
    })!;
    if (write(field.page, at, [change])) changed('action');
  };

  const setChoices = (choices: readonly BuiltFieldChoice[], defaultOption: string) => {
    if (!selected || !field || !('options' in field)) return;
    const copy = choicesRefusal(choices);
    refuseChoices(copy ? { id: selected, copy } : null);
    if (copy) return debugLog('[pdf] field-refused reason=choices');
    const changes = choicesChanges(selected, field, choices, defaultOption, built);
    if (changes.length === 0 || !write(field.page, at, changes)) return;
    changed('options');
    if (BuiltFields.optionProperties(field).defaultOption !== defaultOption)
      changed('defaultOption');
  };

  const setRange = (range: BuiltFieldRange | null) => {
    if (field?.type !== 'text' || JSON.stringify(field.range ?? null) === JSON.stringify(range))
      return;
    setShared('range', range && { ...range });
  };
  const setCalculation = (calculation: BuiltFieldCalculation | null) => {
    if (
      field?.type !== 'text' ||
      JSON.stringify(field.calculation ?? null) === JSON.stringify(calculation)
    )
      return;
    setShared('calculation', calculation && JSON.parse(JSON.stringify(calculation)));
  };
  // A formula typed: checked against the document's fields, written where it reads.
  const setFormula = (typed: string) => {
    if (!selected || field?.type !== 'text') return;
    const formula = typed.trim();
    const check = BuiltFieldCalculations.checkFormula(formula, field.name, known);
    if (!check.ok) {
      debugLog('[pdf] field-refused reason=formula');
      return refuseFormula({ id: selected, copy: check.copy });
    }
    refuseFormula(null);
    setCalculation({ kind: 'formula', formula });
  };
  return {
    setOnValue,
    setFormat,
    setDatePattern,
    setAction,
    setChoices,
    setRange,
    setCalculation,
    setFormula,
  };
}
