// A field filled (docs/specs/035-pdf-documents/fields.md "Filling", "Together"): the value a person left in a field,
// held in the live changes by the field's full name with who filled it and when, as one step of their undo on the
// page. A value the field already shows is not sent. A picture field's value is its picture, with empty text
// (fields.md "Picture fields").
import {
  PdfChange,
  PdfLiveChanges,
  type FieldPicture,
  type FieldValue,
  type PageField,
  type PageInfo,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Pick<Extract<PdfDocumentOpen, { phase: 'ready' }>, 'binding' | 'undo'>;

/** A field's type as telemetry and the log name it (fields.md "Telemetry and observability"). */
export type PdfFieldKind =
  'Text' | 'MultiLine' | 'Comb' | 'TickBox' | 'Radio' | 'Dropdown' | 'List' | 'Picture';

export const pdfFieldKind = (field: PageField): PdfFieldKind | null => {
  switch (field.type) {
    case 'text':
      return field.comb ? 'Comb' : field.multiline ? 'MultiLine' : 'Text';
    case 'tick-box':
      return 'TickBox';
    case 'radio':
      return 'Radio';
    case 'dropdown':
      return 'Dropdown';
    case 'list':
      return 'List';
    case 'picture':
      return 'Picture';
    default:
      return null;
  }
};

/**
 * A field's value as it shows now: what was filled in LiveDoc, else what the file holds. A picture field shows its
 * picture's key, and empty where it holds none or was never filled: the file's own picture is never read out.
 */
export function shownValue(
  filled: ReadonlyMap<string, FieldValue>,
  field: PageField,
): FieldValue['value'] {
  const held = filled.get(field.name);
  if (field.type === 'picture') return held?.picture?.key ?? '';
  if (held) return held.value;
  if (field.type === 'list')
    return field.options.filter((option) => option.chosen).map((option) => option.label);
  // A radio group's value is its field's, whichever of its buttons this place is.
  if (field.type === 'tick-box' || field.type === 'radio') return field.value || 'Off';
  return field.value;
}

const same = (a: FieldValue['value'], b: FieldValue['value']): boolean =>
  typeof a === 'string' || typeof b === 'string'
    ? a === b
    : a.length === b.length && a.every((each, at) => each === b[at]);

/**
 * Fills `field` on `page` with `value`, by `by`: one step of undo on the page, logged and counted. False where the
 * field shows that value already, and nothing is sent.
 */
export function fillField({
  ready,
  page,
  field,
  value,
  picture,
  shown,
  by,
  byKey,
}: {
  ready: Ready;
  page: PageInfo;
  field: PageField;
  value: FieldValue['value'];
  // A picture field's picture; none empties it.
  picture?: FieldPicture;
  // The value the field shows now.
  shown: FieldValue['value'];
  by: string;
  // The adder key of who fills, which makes the value theirs to clear (fields.md "Together"); null for none.
  byKey: string | null;
}): boolean {
  const kind = pdfFieldKind(field);
  const pictured = field.type === 'picture';
  if (!kind || same(pictured ? (picture?.key ?? '') : value, shown)) return false;
  const filled: FieldValue = {
    field: field.name,
    value: pictured ? '' : value,
    ...(pictured && picture ? { picture } : {}),
    by,
    at: Date.now(),
    ...(byKey ? { byKey } : {}),
  };
  const { doc } = ready.binding;
  ready.undo.step({ page: page.name }, () =>
    PdfChange.apply(doc, PdfChange.fill(filled), PDF_LOCAL_ORIGIN),
  );
  debugLog(`[pdf] field-filled type=${kind}`);
  track('Pdf', 'Changed', `Field.${kind}`);
  return true;
}

/** The values filled in LiveDoc, by field name. */
export const filledValues = (
  doc: Parameters<typeof PdfLiveChanges.fieldValues>[0],
): ReadonlyMap<string, FieldValue> =>
  new Map(PdfLiveChanges.fieldValues(doc).map((value) => [value.field, value]));

/**
 * Writes each field its value as one undo step made at `page`, by `by` (fields.md "Filling"): Clear all fields' and
 * Import field data's.
 */
export function fillAsOneStep({
  ready,
  page,
  values,
  by,
  byKey,
}: {
  ready: Ready;
  page: PageInfo;
  values: readonly { readonly field: PageField; readonly value: FieldValue['value'] }[];
  by: string;
  byKey: string | null;
}): void {
  const { doc } = ready.binding;
  const at = Date.now();
  ready.undo.step({ page: page.name }, () => {
    for (const { field, value } of values)
      PdfChange.apply(
        doc,
        PdfChange.fill({ field: field.name, value, by, at, ...(byKey ? { byKey } : {}) }),
        PDF_LOCAL_ORIGIN,
      );
  });
}
