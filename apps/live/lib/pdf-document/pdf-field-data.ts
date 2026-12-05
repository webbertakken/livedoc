// A PDF's field data (docs/specs/035-pdf-documents/fields.md "Field data"): what Export field data writes, each field
// once by its full name but buttons, signature and picture fields, its value as shown now; what Import field data sets,
// each value a field the person may fill takes, the rest skipped by name; and what each says.
import {
  FieldBehaviour,
  type FieldDataEntry,
  type FieldDataRefusal,
  type FieldValue,
  type PageField,
} from '@livedoc/pdf-documents';
import { shownValue } from './pdf-field-fill';
import { isFillable } from './pdf-field-tabbing';

type Pages = readonly (readonly PageField[])[];

/** fields.md "Field data" (default copy): the export dialog, the import's answers. */
export const PDF_FIELD_DATA_COPY = {
  title: 'Export field data',
  format: 'Format',
  xfdf: 'XFDF',
  fdf: 'FDF',
  export: 'Export',
  nothing: 'That file holds no field data LiveDoc can read.',
  tooLarge: 'That file is too large: field data files of up to 8 MB can be imported.',
  noValues: 'This PDF has no fields to export.',
  failed: "LiveDoc couldn't export the field data. Try again.",
} as const;

const EXPORTED_TYPES: ReadonlySet<PageField['type']> = new Set([
  'text',
  'tick-box',
  'radio',
  'dropdown',
  'list',
]);

/** Each field's place once, the first in the pages' order. */
const firstPlaces = (pages: Pages): PageField[] => {
  const seen = new Set<string>();
  return pages.flat().filter((field) => !seen.has(field.name) && Boolean(seen.add(field.name)));
};

/** What Export field data writes: each field once, its value as shown now. */
export const fieldDataEntries = (
  pages: Pages,
  filled: ReadonlyMap<string, FieldValue>,
): FieldDataEntry[] =>
  firstPlaces(pages)
    .filter((field) => EXPORTED_TYPES.has(field.type))
    .map((field) => ({
      name: field.name,
      value: shownValue(filled, field),
      ...(field.type === 'tick-box' || field.type === 'radio' ? { asName: true } : {}),
    }));

/** The value `field` takes for `given`, as a value typed is held; null where it takes none. */
function taken(field: PageField, places: readonly PageField[], given: FieldDataEntry['value']) {
  const options = field.options.map((option) => option.label);
  const one = typeof given === 'string' ? given : given.length === 1 ? given[0]! : null;
  switch (field.type) {
    case 'tick-box':
    case 'radio': {
      const buttons = places.map((place) => place.onValue);
      return one !== null && (one === 'Off' || buttons.includes(one)) ? one : null;
    }
    case 'dropdown':
      return one !== null && (field.ownValue || options.includes(one)) ? one : null;
    case 'list': {
      const chosen = typeof given === 'string' ? (given === '' ? [] : [given]) : [...given];
      const fits = field.severalChoices || chosen.length <= 1;
      return fits && chosen.every((option) => options.includes(option)) ? chosen : null;
    }
    case 'text': {
      if (one === null || (field.maxLength > 0 && one.length > field.maxLength)) return null;
      const checked = FieldBehaviour.left(field.behaviour, one);
      return checked.ok ? checked.value : null;
    }
    default:
      return null;
  }
}

const same = (a: FieldValue['value'], b: FieldValue['value']): boolean =>
  typeof a === 'string' || typeof b === 'string'
    ? a === b
    : a.length === b.length && a.every((each, at) => each === b[at]);

/** A field and the value an import gives it. */
export type PdfFieldImported = { readonly field: PageField; readonly value: FieldValue['value'] };

/**
 * What Import field data sets: each entry naming a field the person may fill and given a value it takes, but one it
 * shows already; `skipped` names the rest, absent, not fillable or refused, in the file's order.
 */
export function valuesToImport(
  pages: Pages,
  filled: ReadonlyMap<string, FieldValue>,
  entries: readonly FieldDataEntry[],
): { readonly set: PdfFieldImported[]; readonly skipped: string[] } {
  const placesOf = new Map<string, PageField[]>();
  for (const field of pages.flat()) {
    const list = placesOf.get(field.name);
    if (list) list.push(field);
    else placesOf.set(field.name, [field]);
  }
  const set: PdfFieldImported[] = [];
  const skipped: string[] = [];
  const done = new Set<string>();
  for (const entry of entries) {
    const places = (placesOf.get(entry.name) ?? []).filter(isFillable);
    const field = places[0];
    const value = field && !done.has(entry.name) ? taken(field, places, entry.value) : null;
    if (!field || value === null) {
      skipped.push(entry.name);
      continue;
    }
    done.add(entry.name);
    if (!same(value, shownValue(filled, field))) set.push({ field, value });
  }
  return { set, skipped };
}

/** What an import says: how many values it set, and up to three of the names it skipped. */
export function importedFieldsCopy(count: number, skipped: readonly string[]): string {
  const imported = `${count} ${count === 1 ? 'value' : 'values'} imported.`;
  if (skipped.length === 0) return imported;
  const named = skipped.slice(0, 3);
  const more = skipped.length - named.length;
  const list =
    more > 0
      ? `${named.join(', ')} and ${more} more`
      : named.length === 1
        ? named[0]
        : `${named.slice(0, -1).join(', ')} and ${named.at(-1)}`;
  return `${imported} Skipped: ${list}.`;
}

/** What a refused import says. */
export const fieldDataRefusedCopy = (reason: FieldDataRefusal | 'size'): string =>
  reason === 'size' ? PDF_FIELD_DATA_COPY.tooLarge : PDF_FIELD_DATA_COPY.nothing;
