// The values people filled in, drawn into a file's fields (docs/specs/035-pdf-documents/fields.md "Filling": a value
// filled shows on the page for everyone, drawn by the file's own form). Each value is set into its field and its
// places drawn again in the field's own font and appearance; a field no longer given gets the value the stored file
// holds back. The stored file is never touched: only the reader's copy
// in memory changes, and a bake writes from the stored bytes.
import type { FieldValue } from '../field-value';
import type { PdfFieldType } from '../file-field';
import { PDF_MAX_FIELDS } from '../limits';
import { readFields } from './read-fields';
import type { ReaderFile } from './reader-file';

type Value = FieldValue['value'];

/** One place a field shows: its page, and its place among the page's annotations. */
type Place = { readonly page: number; readonly at: number; readonly onValue: string };

type Indexed = {
  readonly type: PdfFieldType;
  readonly takes: boolean;
  readonly ownValue: boolean;
  readonly severalChoices: boolean;
  readonly maxLength: number;
  readonly options: readonly string[];
  readonly places: readonly Place[];
  /** The value the stored file holds, as a value filled would be held. */
  readonly stored: Value;
};

/** What the reader's form shows of the values filled, while one file is open. */
export type ShownFields = {
  readonly fields: ReadonlyMap<string, Indexed>;
  /** The values set into the form now, by field name. */
  readonly shown: Map<string, Value>;
};

const OFF = 'Off';

const same = (a: Value, b: Value): boolean =>
  typeof a === 'string' || typeof b === 'string'
    ? a === b
    : a.length === b.length && a.every((each, at) => each === b[at]);

/** Every field of the file, read once, with the value the stored file holds. */
function indexFields(file: ReaderFile): ReadonlyMap<string, Indexed> {
  const fields = new Map<string, Indexed>();
  let read = 0;
  for (let page = 0; page < file.count && read < PDF_MAX_FIELDS; page += 1) {
    const onPage = readFields(file, page, PDF_MAX_FIELDS - read);
    // Each field read is a widget annotation; its place among the page's annotations is found again when it is set.
    const places = widgetPlaces(file, page);
    onPage.forEach((field, n) => {
      const place = { page, at: places[n] ?? -1, onValue: field.onValue };
      const known = fields.get(field.name);
      if (known) {
        const on = field.on ? field.onValue : null;
        fields.set(field.name, {
          ...known,
          places: [...known.places, place],
          stored: known.type === 'radio' && on ? on : known.stored,
        });
        return;
      }
      fields.set(field.name, {
        type: field.type,
        takes:
          !field.readOnly &&
          !field.password &&
          field.type !== 'button' &&
          field.type !== 'signature',
        ownValue: field.ownValue,
        severalChoices: field.severalChoices,
        maxLength: field.maxLength,
        options: field.options.map((option) => option.label),
        places: [place],
        stored: storedValueOf(field),
      });
    });
    read += onPage.length;
  }
  return fields;
}

function storedValueOf(field: ReturnType<typeof readFields>[number]): Value {
  if (field.type === 'list')
    return field.options.filter((option) => option.chosen).map((option) => option.label);
  if (field.type === 'tick-box' || field.type === 'radio') return field.on ? field.onValue : OFF;
  return field.value;
}

/** The places of a page's widgets among its annotations, in the order readFields reads them. */
function widgetPlaces(file: ReaderFile, index: number): number[] {
  return (
    file.withFormPage(index, (page, form) => {
      const { p } = file;
      const places: number[] = [];
      if (!form) return places;
      for (let n = 0, count = p.FPDFPage_GetAnnotCount(page); n < count; n += 1) {
        const annotation = p.FPDFPage_GetAnnot(page, n);
        if (!annotation) continue;
        // readFields reads a widget of a type it knows: a field type of 0 or past signature is not one.
        const type = p.FPDFAnnot_GetFormFieldType(form, annotation);
        if (p.FPDFAnnot_GetSubtype(annotation) === 20 && type >= 1 && type <= 7) places.push(n);
        p.FPDFPage_CloseAnnot(annotation);
      }
      return places;
    }) ?? []
  );
}

/** Whether the field takes the value, before anything is set: as the bake writes it (fields.md "In the file"). */
function fits(field: Indexed, value: Value): boolean {
  if (!field.takes) return false;
  // The reader draws a list with one option chosen: a list given none or several is shown by the surface's own list.
  if (field.type === 'list')
    return (
      typeof value !== 'string' &&
      value.length === 1 &&
      value.every((each) => field.options.includes(each))
    );
  if (typeof value !== 'string') return false;
  if (field.type === 'text') return field.maxLength === 0 || value.length <= field.maxLength;
  if (field.type === 'radio')
    return value === OFF || field.places.some((place) => place.onValue === value);
  if (field.type === 'dropdown') return field.ownValue || field.options.includes(value);
  return true;
}

/**
 * Sets a value into its field and draws each of its places again in the field's own font, through the reader's own
 * calls that perform nothing: no focus, no keystroke, so no action or script of the file is ever asked for (security.md
 * "Links and actions"). False where the reader did not take it.
 */
function setValue(file: ReaderFile, field: Indexed, value: Value): boolean {
  const { p } = file;
  const first = field.places[0];
  if (!first) return false;
  // A tick box is on by its own on value; a list given one option is given that option.
  const text =
    typeof value !== 'string'
      ? (value[0] ?? '')
      : field.type === 'tick-box' && value !== OFF
        ? first.onValue
        : value;
  const set =
    file.withFormPage(first.page, (page, form) => {
      const annotation = form ? p.FPDFPage_GetAnnot(page, first.at) : 0;
      if (!annotation) return false;
      const wide = file.wide(text);
      try {
        return Boolean(p.EPDFAnnot_SetFormFieldValue(form, annotation, wide));
      } finally {
        file.free(wide);
        p.FPDFPage_CloseAnnot(annotation);
      }
    }) ?? false;
  if (!set) return false;
  for (const place of field.places)
    file.withPage(place.page, (page) => {
      const annotation = p.FPDFPage_GetAnnot(page, place.at);
      if (!annotation) return;
      p.EPDFAnnot_GenerateFormFieldAP(annotation);
      p.FPDFPage_CloseAnnot(annotation);
    });
  return true;
}

/**
 * Shows the values given in the reader's form, every field given none as the stored file holds it; answers how many
 * values given the file's fields do not take, each of which leaves its field as stored.
 */
export function showFieldValues(file: ReaderFile, values: readonly FieldValue[]): number {
  if (!file.doc) return values.length;
  if (!file.formOf()) return values.length;
  file.shownFields ??= { fields: indexFields(file), shown: new Map() };
  const { fields, shown } = file.shownFields;
  const wanted = new Map(values.map((each) => [each.field, each.value]));
  let refused = 0;
  for (const name of new Set([...shown.keys(), ...wanted.keys()])) {
    const field = fields.get(name);
    const value = wanted.get(name);
    if (!field) {
      refused += 1;
      continue;
    }
    const now = shown.get(name) ?? field.stored;
    const ok = value !== undefined && fits(field, value);
    if (value !== undefined && !ok) refused += 1;
    const next = ok ? value : field.stored;
    if (!same(now, next) && !setValue(file, field, next)) {
      // A value the form would not take leaves the field as the stored file has it.
      setValue(file, field, field.stored);
      shown.delete(name);
      if (ok) refused += 1;
      continue;
    }
    if (ok) shown.set(name, next);
    else shown.delete(name);
  }
  return refused;
}
