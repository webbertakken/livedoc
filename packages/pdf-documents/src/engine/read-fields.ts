// The places on a page where a file's fields show (docs/specs/035-pdf-documents/fields.md "What a file's fields
// are"), each with what the file says of its field.
import { FieldBehaviour } from '../field-scripts';
import { FileFieldChanges } from '../file-field-change';
import { type FieldOption, type PageField, type PdfFieldType } from '../file-field';
import {
  PDF_FIELD_NAME_MAX_CHARS,
  PDF_FIELD_OPTIONS_MAX,
  PDF_FIELD_SCRIPT_MAX_CHARS,
  PDF_FIELD_VALUE_MAX_CHARS,
  PDF_MAX_FIELDS,
  PDF_NAME_MAX_CHARS,
} from '../limits';
import { rectOf } from './read-marks';
import type { ReaderFile } from './reader-file';

// A field's place on a page, by the reader's number for what sits there.
const WIDGET = 20;
// FPDFAnnot_GetFormFieldType's answers LiveDoc knows; every other type is drawn as the file drew it and not listed.
const FIELD_TYPES: Readonly<Record<number, PdfFieldType>> = {
  1: 'button',
  2: 'tick-box',
  3: 'radio',
  4: 'dropdown',
  5: 'list',
  6: 'text',
  7: 'signature',
};
// What the file says of a field, by the standard's bit: read-only, required, multi-line, password, a dropdown that
// takes a value of one's own, a list that takes several, a comb.
const FIELD_READ_ONLY = 1 << 0;
const FIELD_REQUIRED = 1 << 1;
const FIELD_MULTILINE = 1 << 12;
const FIELD_PASSWORD = 1 << 13;
const FIELD_OWN_VALUE = 1 << 18;
const FIELD_COMB = 1 << 24;
const FIELD_SEVERAL = 1 << 21;
// A field's scripts, by the event each answers: a keystroke, a format, a validation, a calculation.
const SCRIPT_EVENTS = { keystroke: 12, format: 13, validate: 14, calculate: 15 } as const;
// What sits on a page is not shown where the file says hidden, or no view; printed where it says print.
const HIDDEN = 1 << 1;
const PRINT = 1 << 2;
const NO_VIEW = 1 << 5;
const NOT_SHOWN = HIDDEN | NO_VIEW;

/** A place's visibility by its widget's flags (ISO 32000-2, 12.5.3), as building writes them. */
const visibilityOf = (flags: number): PageField['visibility'] =>
  (flags & HIDDEN) !== 0
    ? 'hidden'
    : (flags & NO_VIEW) !== 0
      ? (flags & PRINT) !== 0
        ? 'print-only'
        : 'hidden'
      : (flags & PRINT) !== 0
        ? 'visible'
        : 'no-print';

/** The places on a page where the file's fields show, at most `most` (fields.md "What a file's fields are"). */
export function readFields(
  file: ReaderFile,
  index: number,
  most = PDF_MAX_FIELDS,
): readonly PageField[] {
  const { p } = file;
  return (
    file.withFormPage(index, (page, form) => {
      if (!form) return [];
      const fields: PageField[] = [];
      const count = p.FPDFPage_GetAnnotCount(page);
      let n = 0;
      for (; n < count && fields.length < most; n += 1) {
        const annotation = p.FPDFPage_GetAnnot(page, n);
        if (!annotation) continue;
        const type =
          p.FPDFAnnot_GetSubtype(annotation) === WIDGET
            ? FIELD_TYPES[p.FPDFAnnot_GetFormFieldType(form, annotation)]
            : undefined;
        if (type) fields.push(fieldOf(file, form, annotation, type));
        p.FPDFPage_CloseAnnot(annotation);
      }
      if (n < count) file.clamped('list');
      return fields;
    }) ?? []
  );
}

function fieldOf(
  file: ReaderFile,
  form: number,
  annotation: number,
  type: PdfFieldType,
): PageField {
  const { p } = file;
  const flags = p.FPDFAnnot_GetFormFieldFlags(form, annotation);
  const password = type === 'text' && (flags & FIELD_PASSWORD) !== 0;
  const pressed = type === 'tick-box' || type === 'radio';
  // A password field's value is never read out of the file; a button and a signature field hold no text.
  const valued = !password && type !== 'button' && type !== 'signature';
  const options = type === 'dropdown' || type === 'list' ? optionsOf(file, form, annotation) : [];
  // A dropdown's value is the shown name of its option chosen, the file holding its stored value; a value of one's
  // own, chosen from none, is the value.
  const chosen = type === 'dropdown' ? options.find((option) => option.chosen) : undefined;
  const widgetFlags = p.FPDFAnnot_GetFlags(annotation);
  const object = p.EPDFAnnot_GetObjectNumber(annotation);
  return {
    id: object > 0 ? FileFieldChanges.idOf(object) : null,
    name: file.written(PDF_FIELD_NAME_MAX_CHARS, (buffer, size) =>
      p.FPDFAnnot_GetFormFieldName(form, annotation, buffer, size),
    ),
    type,
    rect: rectOf(file, annotation),
    value: chosen
      ? chosen.label
      : valued
        ? file.written(PDF_FIELD_VALUE_MAX_CHARS, (buffer, size) =>
            p.FPDFAnnot_GetFormFieldValue(form, annotation, buffer, size),
          )
        : '',
    on: pressed ? Boolean(p.FPDFAnnot_IsChecked(form, annotation)) : null,
    onValue: pressed
      ? file.written(PDF_NAME_MAX_CHARS, (buffer, size) =>
          p.FPDFAnnot_GetFormFieldExportValue(form, annotation, buffer, size),
        )
      : '',
    options,
    label: file.written(PDF_NAME_MAX_CHARS, (buffer, size) =>
      p.FPDFAnnot_GetFormFieldAlternateName(form, annotation, buffer, size),
    ),
    readOnly: (flags & FIELD_READ_ONLY) !== 0,
    required: (flags & FIELD_REQUIRED) !== 0,
    hidden: (widgetFlags & NOT_SHOWN) !== 0,
    visibility: visibilityOf(widgetFlags),
    multiline: type === 'text' && (flags & FIELD_MULTILINE) !== 0,
    comb: type === 'text' && (flags & FIELD_COMB) !== 0,
    maxLength: type === 'text' ? maxLengthOf(file, annotation) : 0,
    password,
    // PDFium hands no field apart from its widget, so such a field's value is not seen: it reads unsigned.
    signed: type === 'signature' && Boolean(p.FPDFAnnot_HasKey(annotation, 'V')),
    severalChoices: type === 'list' && (flags & FIELD_SEVERAL) !== 0,
    ownValue: type === 'dropdown' && (flags & FIELD_OWN_VALUE) !== 0,
    // A text field's and a dropdown's value is formatted and reckoned; no other's.
    behaviour:
      type === 'text' || type === 'dropdown'
        ? FieldBehaviour.read(scriptsOf(file, form, annotation))
        : FieldBehaviour.none(),
  };
}

/**
 * A field's scripts as text, never run (fields.md "Formats and calculations"); one past the longest LiveDoc reads is
 * read one character longer, so it is not understood rather than read cut.
 */
function scriptsOf(file: ReaderFile, form: number, annotation: number) {
  const read = (event: number) =>
    file.written(PDF_FIELD_SCRIPT_MAX_CHARS + 1, (buffer, size) =>
      file.p.FPDFAnnot_GetFormAdditionalActionJavaScript(form, annotation, event, buffer, size),
    );
  return {
    keystroke: read(SCRIPT_EVENTS.keystroke),
    format: read(SCRIPT_EVENTS.format),
    validate: read(SCRIPT_EVENTS.validate),
    calculate: read(SCRIPT_EVENTS.calculate),
  };
}

/** A text field's most characters, as its own dictionary says (the reader reads no other); 0 for none. */
function maxLengthOf(file: ReaderFile, annotation: number): number {
  const { p } = file;
  const out = file.alloc(4);
  const read = p.FPDFAnnot_GetNumberValue(annotation, 'MaxLen', out);
  const length = read ? file.runtime.getValue(out, 'float') : 0;
  file.free(out);
  return Number.isInteger(length) && length > 0 ? Math.min(length, PDF_FIELD_VALUE_MAX_CHARS) : 0;
}

function optionsOf(file: ReaderFile, form: number, annotation: number): FieldOption[] {
  const { p } = file;
  const count = Math.min(p.FPDFAnnot_GetOptionCount(form, annotation), PDF_FIELD_OPTIONS_MAX);
  const options: FieldOption[] = [];
  for (let n = 0; n < count; n += 1)
    options.push({
      label: file.written(PDF_NAME_MAX_CHARS, (buffer, size) =>
        p.FPDFAnnot_GetOptionLabel(form, annotation, n, buffer, size),
      ),
      chosen: Boolean(p.FPDFAnnot_IsOptionSelected(form, annotation, n)),
    });
  return options;
}
