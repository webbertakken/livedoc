// A dropdown's or a list's options (docs/specs/035-pdf-documents/building-fields.md "Properties": Options): 1 to
// PDF_FIELD_OPTIONS_MAX of them, each shown name 1 to PDF_FIELD_NAME_MAX_CHARS characters and its own, each stored
// value up to as many, empty for the shown name. They are the field's: written on every box built with its name, with
// its default option, which a rename keeps and a removal leaves none. Pure.
import {
  BuiltFields,
  PDF_FIELD_NAME_MAX_CHARS,
  PDF_FIELD_OPTIONS_MAX,
  PdfChange,
  type BuiltField,
  type BuiltFieldChoice,
  type BuiltFieldId,
} from '@livedoc/pdf-documents';

export const CHOICES_COPY = `Give each option its own name of 1 to ${PDF_FIELD_NAME_MAX_CHARS} characters.`;

/** Whether options can be written: a count in range, each shown name in range and its own, each value in range. */
export function choicesRefusal(choices: readonly BuiltFieldChoice[]): string | null {
  const names = new Set(choices.map(({ text }) => text));
  const fits =
    choices.length >= 1 &&
    choices.length <= PDF_FIELD_OPTIONS_MAX &&
    names.size === choices.length &&
    choices.every(
      ({ text, value }) =>
        text.length >= 1 &&
        text.length <= PDF_FIELD_NAME_MAX_CHARS &&
        value.length <= PDF_FIELD_NAME_MAX_CHARS,
    );
  return fits ? null : CHOICES_COPY;
}

/**
 * The changes that give field `id`, and every box built with its name, these options and this default (empty for
 * none): a value equal to its shown name kept as none, the stored values unset where all are.
 */
export function choicesChanges(
  id: BuiltFieldId,
  field: BuiltField,
  choices: readonly BuiltFieldChoice[],
  defaultOption: string,
  built: ReadonlyMap<BuiltFieldId, BuiltField>,
): readonly PdfChange[] {
  const options = choices.map(({ text }) => text);
  const values = choices.map(({ text, value }) => (value === text ? '' : value));
  const valued = values.some((value) => value !== '');
  const chosen = options.includes(defaultOption) ? defaultOption : '';
  const changes: PdfChange[] = [];
  for (const [other, box] of built) {
    if (other !== id && (box.name !== field.name || box.type !== field.type)) continue;
    const { set, unset } = BuiltFields.delta(box, { defaultOption: chosen });
    const change = PdfChange.changeBuiltField(other, {
      set: { ...set, options, ...(valued ? { optionValues: values } : {}) },
      unset: [...unset, ...(valued ? [] : ['optionValues'])],
    });
    if (change) changes.push(change);
  }
  return changes;
}
