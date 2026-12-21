// A built dropdown's or list's Options in the file (docs/specs/035-pdf-documents/building-fields.md "In the file"):
// the options the writer's choice makers take, so they write its stored values, Typing allowed or Several allowed and
// its default as `DV` and `V`; and what they take no option for: each option's shown name beside its stored value in
// `Opt`, and the Sort flag, the options written in its order.
import { PdfArray, PdfNumber, PdfString, type PdfDict } from '@libpdf/core';
import { BuiltFields, type BuiltField } from '../built-field';

/** The field flag that says the options are sorted (ISO 32000-2, 12.7.5.4, bit 20). */
const SORT = 1 << 19;

/** The choice makers' options: the stored values in order, typing or several, and the default's stored value. */
export function makerChoiceOptionsOf(field: BuiltField) {
  const choices = BuiltFields.choices(field);
  const options = BuiltFields.optionProperties(field);
  const chosen = choices.find(({ text }) => text === options.defaultOption);
  return {
    options: choices.map(({ value }) => value),
    ...(options.typing ? { editable: true } : {}),
    ...(options.several ? { multiSelect: true } : {}),
    ...(chosen ? { defaultValue: chosen.value } : {}),
  };
}

/** The list maker's options, its default a list of one. */
export function makerListOptionsOf(field: BuiltField) {
  const { defaultValue, ...rest } = makerChoiceOptionsOf(field);
  return { ...rest, ...(defaultValue === undefined ? {} : { defaultValue: [defaultValue] }) };
}

/** Onto a choice field made here: each option's shown name beside its stored value where the two differ, and Sort. */
export function writeOwnChoiceOptions(dict: PdfDict, field: BuiltField): void {
  const choices = BuiltFields.choices(field);
  if (choices.some(({ text, value }) => text !== value))
    dict.set(
      'Opt',
      new PdfArray(
        choices.map(({ text, value }) =>
          text === value
            ? PdfString.fromString(text)
            : PdfArray.of(PdfString.fromString(value), PdfString.fromString(text)),
        ),
      ),
    );
  if (BuiltFields.optionProperties(field).sorted)
    dict.set('Ff', PdfNumber.of((dict.getNumber('Ff')?.value ?? 0) | SORT));
}
