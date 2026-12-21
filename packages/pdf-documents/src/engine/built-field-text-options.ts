// A built text or date field's Options in the file (docs/specs/035-pdf-documents/building-fields.md "In the file"):
// the options the writer's text maker takes, so it writes the field's `Q`, `DV` and `V`, `MaxLen` and its Multi-line,
// Password and Comb flags and draws every appearance with them; and the Scroll long text flag it takes no option for.
import { PdfNumber, type PdfDict, type TextAlignment, type TextFieldOptions } from '@libpdf/core';
import { BuiltFields, type BuiltField } from '../built-field';
import type { BuiltFieldAlignment } from '../built-field-option-properties';

/** The field flag that keeps a text field from scrolling (ISO 32000-2, 12.7.5.3, bit 24). */
const DO_NOT_SCROLL = 1 << 23;

const ALIGNMENTS: Readonly<Record<BuiltFieldAlignment, TextAlignment>> = {
  left: 'left',
  centre: 'center',
  right: 'right',
};

/** The text maker's options for a field's Options: each only where it is not a new field's. */
export function makerTextOptionsOf(field: BuiltField): TextFieldOptions {
  const options = BuiltFields.optionProperties(field);
  return {
    ...(options.alignment === 'left' ? {} : { alignment: ALIGNMENTS[options.alignment] }),
    ...(options.defaultValue === '' ? {} : { defaultValue: options.defaultValue }),
    ...(options.multiLine ? { multiline: true } : {}),
    ...(options.password ? { password: true } : {}),
    ...(options.limit > 0 ? { maxLength: options.limit } : {}),
    ...(options.comb ? { comb: true } : {}),
  };
}

/** The Options the text maker takes no option for onto a field it made: Scroll long text off. */
export function writeOwnTextOptions(dict: PdfDict, field: BuiltField): void {
  if (BuiltFields.optionProperties(field).scrolls) return;
  dict.set('Ff', PdfNumber.of((dict.getNumber('Ff')?.value ?? 0) | DO_NOT_SCROLL));
}
