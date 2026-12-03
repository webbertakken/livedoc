// Moving through a PDF's fields (docs/specs/035-pdf-documents/fields.md "Filling": tab order, Next field): the stops
// are the places a person fills, page after page, each page's in its tab order as the engine answers them; a radio
// group is one stop, its arrows moving within it. Past either end there is no stop: the page's own keys go on.
import type { PageField } from '@livedoc/pdf-documents';

/** Whether a field is a control a person fills: shown, not read-only, nor a password, a button or a signature. */
export const isFillable = (field: PageField): boolean =>
  !field.hidden &&
  !field.readOnly &&
  !field.password &&
  field.type !== 'button' &&
  field.type !== 'signature';

/** A place on a page by its page's index and its place in that page's tab order. */
export type PdfFieldPlace = { readonly page: number; readonly at: number };

/** A stop of the tab order: a place, or a radio group by its first place on its page. */
export type PdfFieldStop = PdfFieldPlace & {
  readonly name: string;
  /** A radio group: the keys go to its chosen button, else this one. */
  readonly group: boolean;
};

/** The stops of every page's fields, in order. */
export function fieldStops(pages: readonly (readonly PageField[])[]): PdfFieldStop[] {
  return pages.flatMap((fields, page) => {
    const grouped = new Set<string>();
    return fields.flatMap((field, at): PdfFieldStop[] => {
      if (!isFillable(field)) return [];
      const group = field.type === 'radio';
      if (group) {
        if (grouped.has(field.name)) return [];
        grouped.add(field.name);
      }
      return [{ page, at, name: field.name, group }];
    });
  });
}

/** The stop a place belongs to: itself, or its radio group's on its page; -1 for a place that is no stop. */
function stopOf(
  stops: readonly PdfFieldStop[],
  from: PdfFieldPlace & { readonly name: string },
): number {
  return stops.findIndex(
    (stop) =>
      stop.page === from.page && (stop.at === from.at || (stop.group && stop.name === from.name)),
  );
}

/** The stop after (or before, `back`) the place that has the keys; null past either end, or from no stop. */
export function stepFrom(
  stops: readonly PdfFieldStop[],
  from: PdfFieldPlace & { readonly name: string },
  back: boolean,
): PdfFieldStop | null {
  const now = stopOf(stops, from);
  if (now < 0) return null;
  return stops[now + (back ? -1 : 1)] ?? null;
}

/** The first stop on the page `page` or after it; null where none is. */
export const firstStopFrom = (stops: readonly PdfFieldStop[], page: number): PdfFieldStop | null =>
  stops.find((stop) => stop.page >= page) ?? null;
