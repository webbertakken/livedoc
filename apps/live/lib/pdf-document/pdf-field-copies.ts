// Copies of fields built here (docs/specs/035-pdf-documents/building-fields.md "Arranging fields": Duplicate): each its
// own field, named by its word and the next number, every other property its source's, moved by an offset only as far
// as keeps the box around them on the page; a grid of them ("The copies' grid"); and copies on other pages, joined
// or their own ("Across pages"). Pure.
import {
  BuiltFields,
  PDF_FIELD_COPIES_MAX,
  PDF_PASTE_OFFSET_PT,
  type BuiltField,
  type ObjectBounds,
  type PageName,
} from '@livedoc/pdf-documents';
import { ONE_BOX } from './pdf-field-naming';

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

/** The most a grid holds each way, and its gaps' range in millimetres (building-fields.md "The copies' grid"). */
export const FIELD_GRID_MAX = 20;
export const FIELD_GRID_GAP_MAX_MM = 100;

/** Why a grid of copies was refused. */
export type FieldGridRefusal = 'off-page' | 'too-many';

/**
 * A grid of copies of `sources`: `across` by `down` cells, the box around them the top left one, each further cell
 * that box's width and `gapAcross` right and its height and `gapDown` lower, in points; refused where a cell leaves
 * `page` or the copies pass PDF_FIELD_COPIES_MAX or `room`, the fields still to be made. Named row by row past `taken`.
 */
export function fieldGrid(
  sources: readonly BuiltField[],
  {
    across,
    down,
    gapAcross,
    gapDown,
    page,
    taken,
    room,
    now,
  }: {
    across: number;
    down: number;
    gapAcross: number;
    gapDown: number;
    page: ObjectBounds | null;
    taken: readonly string[];
    room: number;
    now: number;
  },
): { readonly copies: BuiltField[] } | { readonly refused: FieldGridRefusal } {
  if (sources.length === 0) return { copies: [] };
  const count = sources.length * (across * down - 1);
  if (count > PDF_FIELD_COPIES_MAX || count > room) return { refused: 'too-many' };
  const rects = sources.map(({ rect }) => rect);
  const left = Math.min(...rects.map(([l]) => l));
  const bottom = Math.min(...rects.map(([, b]) => b));
  const right = Math.max(...rects.map(([, , r]) => r));
  const top = Math.max(...rects.map(([, , , t]) => t));
  const stepAcross = right - left + gapAcross;
  const stepDown = top - bottom + gapDown;
  if (page) {
    const farRight = right + (across - 1) * stepAcross;
    const farBottom = bottom - (down - 1) * stepDown;
    if (farRight > page[2] || farBottom < page[1]) return { refused: 'off-page' };
  }
  const names = [...taken];
  const copies: BuiltField[] = [];
  for (let row = 0; row < down; row += 1)
    for (let column = 0; column < across; column += 1) {
      if (row === 0 && column === 0) continue;
      const [x, y] = [column * stepAcross, -row * stepDown];
      for (const source of sources) {
        const name = BuiltFields.nameFor(source.type, names);
        names.push(name);
        const [l, b, r, t] = source.rect;
        copies.push({ ...source, name, rect: [l + x, b + y, r + x, t + y] as const, added: now });
      }
    }
  return { copies };
}

/** A page copies go onto: its name, and its box in page space as drawn, null where it is not drawn yet. */
export type FieldCopiesPage = { readonly name: PageName; readonly box: ObjectBounds | null };

/** Why copies across pages were refused. */
export type FieldsAcrossRefusal = 'own-page' | 'too-many';

/**
 * Copies of `sources` on each of `pages` but their own (building-fields.md "Arranging fields": Across pages), each in
 * its source's box, held on the page where it is drawn. `joined`: each keeps its source's name, but for the types
 * written one box each; else each is named past `taken` and the copies before it, the pages in turn. Refused where no
 * page is left, or the copies pass PDF_FIELD_COPIES_MAX or `room`, the fields still to be made.
 */
export function fieldsAcrossPages(
  sources: readonly BuiltField[],
  {
    pages,
    joined,
    taken,
    room,
    now,
  }: {
    pages: readonly FieldCopiesPage[];
    joined: boolean;
    taken: readonly string[];
    room: number;
    now: number;
  },
): { readonly copies: BuiltField[] } | { readonly refused: FieldsAcrossRefusal } {
  const own = sources[0]?.page;
  const onto = pages.filter(({ name }) => name !== own);
  if (sources.length === 0 || onto.length === 0) return { refused: 'own-page' };
  const count = sources.length * onto.length;
  if (count > PDF_FIELD_COPIES_MAX || count > room) return { refused: 'too-many' };
  const rects = sources.map(({ rect }) => rect);
  const [left, bottom, right, top] = [
    Math.min(...rects.map(([l]) => l)),
    Math.min(...rects.map(([, b]) => b)),
    Math.max(...rects.map(([, , r]) => r)),
    Math.max(...rects.map(([, , , t]) => t)),
  ];
  const names = [...taken];
  return {
    copies: onto.flatMap(({ name: page, box }) => {
      const x = box ? heldShift(left, right, 0, box[0], box[2]) : 0;
      const y = box ? heldShift(bottom, top, 0, box[1], box[3]) : 0;
      return sources.map((source): BuiltField => {
        const keeps = joined && !ONE_BOX.has(source.type);
        const name = keeps ? source.name : BuiltFields.nameFor(source.type, names);
        if (!keeps) names.push(name);
        const [l, b, r, t] = source.rect;
        return { ...source, name, page, rect: [l + x, b + y, r + x, t + y] as const, added: now };
      });
    }),
  };
}

/**
 * Fields from the clipboard put on `page` (building-fields.md "Arranging fields": Copy and paste), each its own field
 * named past `taken` and those before it, made at `now`; a button going to a page none of `pages` is goes to the first.
 */
export function pastedFields(
  fields: readonly BuiltField[],
  {
    page,
    pages,
    taken,
    now,
  }: {
    page: PageName;
    pages: readonly PageName[];
    taken: readonly string[];
    now: number;
  },
): BuiltField[] {
  const names = [...taken];
  return fields.map((field): BuiltField => {
    const name = BuiltFields.nameFor(field.type, names);
    names.push(name);
    const pasted = { ...field, name, page, added: now };
    if (pasted.type !== 'button' || pasted.action === 'reset') return pasted;
    return pages.includes(pasted.action.page) ? pasted : { ...pasted, action: { page: pages[0]! } };
  });
}
