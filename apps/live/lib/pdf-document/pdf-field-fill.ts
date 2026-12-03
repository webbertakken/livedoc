// A field filled (docs/specs/035-pdf-documents/fields.md "Filling", "Together"): the value a person left in a field,
// held in the live changes by the field's full name with who filled it and when, as one step of their undo on the
// page. A value the field already shows is not sent.
import {
  PdfChange,
  PdfLiveChanges,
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
  'Text' | 'MultiLine' | 'Comb' | 'TickBox' | 'Radio' | 'Dropdown' | 'List';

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
    default:
      return null;
  }
};

/** A field's value as it shows now: what was filled in LiveDoc, else what the file holds. */
export function shownValue(
  filled: ReadonlyMap<string, FieldValue>,
  field: PageField,
): FieldValue['value'] {
  const held = filled.get(field.name);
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
  shown,
  by,
  byKey,
}: {
  ready: Ready;
  page: PageInfo;
  field: PageField;
  value: FieldValue['value'];
  // The value the field shows now.
  shown: FieldValue['value'];
  by: string;
  // The adder key of who fills, which makes the value theirs to clear (fields.md "Together"); null for none.
  byKey: string | null;
}): boolean {
  const kind = pdfFieldKind(field);
  if (!kind || same(value, shown)) return false;
  const filled: FieldValue = {
    field: field.name,
    value,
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
