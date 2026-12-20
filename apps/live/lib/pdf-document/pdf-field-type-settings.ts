// A built field's settings by its type (docs/specs/035-pdf-documents/building-fields.md "Properties": Options and
// Format): a tick box's on value or a radio button's option, a dropdown's or a list's options, a button's action, a
// text field's Format and a date field's pattern; each one undo step, a refusal said beside its control.
import {
  BUILT_FIELD_DATE_PATTERNS,
  BuiltFields,
  PdfChange,
  type BuiltButtonAction,
  type BuiltField,
  type BuiltFieldChoice,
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

/** A refusal said for the field it was typed for; null for none. */
type Refuse = (refusal: { id: BuiltFieldId; copy: string } | null) => void;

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
  const setShared = (key: 'format' | 'datePattern', value: unknown) => {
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

  return { setOnValue, setFormat, setDatePattern, setAction, setChoices };
}
