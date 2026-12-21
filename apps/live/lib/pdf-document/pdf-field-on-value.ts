// A tick box's on value and a radio button's option (docs/specs/035-pdf-documents/building-fields.md "Properties":
// Options): 1 to PDF_FIELD_NAME_MAX_CHARS characters, never "Off", the state of a box not on; each box's own. A value
// filled as the old one moves to the new one in the same step, where no other box of the field stands for the old.
// Pure.
import {
  PDF_FIELD_NAME_MAX_CHARS,
  PdfChange,
  type BuiltField,
  type BuiltFieldId,
  type FieldValue,
} from '@livedoc/pdf-documents';

export const ON_VALUE_COPY = `Use 1 to ${PDF_FIELD_NAME_MAX_CHARS} characters, other than Off.`;

/** The state of a tick box or radio button that is not on (ISO 32000-2, 12.7.5.2.3). */
const OFF = 'Off';

export type PdfOnValueCheck =
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'refused'; readonly copy: string }
  | { readonly kind: 'changes'; readonly changes: readonly PdfChange[] };

/** What an on value typed for box `id` does: nothing, a refusal, or the changes that write it. */
export function onValueChanges(
  values: readonly FieldValue[],
  id: BuiltFieldId,
  field: Extract<BuiltField, { option: string }>,
  typed: string,
  built: ReadonlyMap<BuiltFieldId, BuiltField>,
): PdfOnValueCheck {
  if (typed === field.option) return { kind: 'unchanged' };
  if (typed.length === 0 || typed.length > PDF_FIELD_NAME_MAX_CHARS || typed === OFF)
    return { kind: 'refused', copy: ON_VALUE_COPY };
  const changes = [PdfChange.changeBuiltField(id, { set: { option: typed }, unset: [] })!];
  const was = values.find(
    ({ field: name, value }) => name === field.name && value === field.option,
  );
  const shared = [...built].some(
    ([other, box]) =>
      other !== id && box.name === field.name && 'option' in box && box.option === field.option,
  );
  if (was && !shared) changes.push(PdfChange.fill({ ...was, value: typed }));
  return { kind: 'changes', changes };
}
