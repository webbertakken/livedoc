// Copies of fields built here (docs/specs/035-pdf-documents/building-fields.md "Arranging fields": Duplicate): each its
// own field, named by its word and the next number, every other property its source's, moved by an offset only as far
// as keeps the box around them on the page. Pure.
import {
  BuiltFields,
  PDF_PASTE_OFFSET_PT,
  type BuiltField,
  type ObjectBounds,
} from '@livedoc/pdf-documents';

/** How far `[from, to]` moves by `by` before it leaves `[least, most]`; a span wider than the room stays. */
const heldShift = (from: number, to: number, by: number, least: number, most: number): number =>
  to - from > most - least ? 0 : Math.min(Math.max(by, least - from), most - to);

/**
 * `sources` copied `by` across and up, in page space, kept on `page` where it is drawn (null: unread, not held);
 * each named past `taken` and the copies before it, made at `now`.
 */
export function fieldCopies(
  sources: readonly BuiltField[],
  {
    by = { x: PDF_PASTE_OFFSET_PT, y: -PDF_PASTE_OFFSET_PT },
    page,
    taken,
    now,
  }: {
    by?: { readonly x: number; readonly y: number };
    page: ObjectBounds | null;
    taken: readonly string[];
    now: number;
  },
): BuiltField[] {
  if (sources.length === 0) return [];
  const rects = sources.map(({ rect }) => rect);
  const [left, bottom, right, top] = [
    Math.min(...rects.map(([l]) => l)),
    Math.min(...rects.map(([, b]) => b)),
    Math.max(...rects.map(([, , r]) => r)),
    Math.max(...rects.map(([, , , t]) => t)),
  ];
  const x = page ? heldShift(left, right, by.x, page[0], page[2]) : by.x;
  const y = page ? heldShift(bottom, top, by.y, page[1], page[3]) : by.y;
  const names = [...taken];
  return sources.map((source) => {
    const name = BuiltFields.nameFor(source.type, names);
    names.push(name);
    const [l, b, r, t] = source.rect;
    return { ...source, name, rect: [l + x, b + y, r + x, t + y] as const, added: now };
  });
}
