// Clear all fields (docs/specs/035-pdf-documents/fields.md "Filling", "Together", "Share roles"): an Editor's empties
// every field a person may fill that holds a value; a Participant's empties the values they filled, those carrying
// their key. Emptied is a text field's and a dropdown's empty text, a tick box's and a radio group's `Off`, a list's
// no option, a picture field's no picture; written as one undo step, by who cleared them.
import type { FieldValue, PageField, PageInfo } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { fillAsOneStep, shownValue } from './pdf-field-fill';
import { isFillable } from './pdf-field-tabbing';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Pick<Extract<PdfDocumentOpen, { phase: 'ready' }>, 'binding' | 'undo'>;

/** Who clears: an Editor, or a Participant by their key (none owns nothing). */
export type PdfFieldClearer =
  { readonly role: 'edit' } | { readonly role: 'participate'; readonly key: string | null };

/** A field and the empty value it is given. */
export type PdfFieldEmptied = { readonly field: PageField; readonly value: FieldValue['value'] };

const emptyOf = (field: PageField): FieldValue['value'] =>
  field.type === 'list' ? [] : field.type === 'tick-box' || field.type === 'radio' ? 'Off' : '';

const isEmpty = (value: FieldValue['value']): boolean =>
  typeof value === 'string' ? value === '' || value === 'Off' : value.length === 0;

/** What Clear all fields empties for `clearer`: each field once, at its first fillable place, in the tab order. */
export function valuesToClear(
  pages: readonly (readonly PageField[])[],
  filled: ReadonlyMap<string, FieldValue>,
  clearer: PdfFieldClearer,
): PdfFieldEmptied[] {
  const seen = new Set<string>();
  return pages.flat().flatMap((field): PdfFieldEmptied[] => {
    if (!isFillable(field) || seen.has(field.name)) return [];
    seen.add(field.name);
    if (isEmpty(shownValue(filled, field))) return [];
    if (clearer.role === 'participate') {
      const theirs = clearer.key !== null && filled.get(field.name)?.byKey === clearer.key;
      if (!theirs) return [];
    }
    return [{ field, value: emptyOf(field) }];
  });
}

/** Writes `values` as one undo step made at `page`, by `by`; counted and logged. */
export function clearFields({
  ready,
  page,
  values,
  by,
  byKey,
  role,
}: {
  ready: Ready;
  page: PageInfo;
  values: readonly PdfFieldEmptied[];
  by: string;
  byKey: string | null;
  role: PdfFieldClearer['role'];
}): void {
  fillAsOneStep({ ready, page, values, by, byKey });
  debugLog(`[pdf] fields-cleared count=${values.length} role=${role}`);
  track('Pdf', 'Cleared', 'Fields');
}
