// A page's tab order (docs/specs/035-pdf-documents/fields.md "Filling"): the order its fields' places are moved
// through, as the page says by its `Tabs`. Rows read top to bottom, then left to right; columns left to right, then
// top to bottom; places within PDF_FIELD_ROW_SLACK_PT of each other share a row or a column. Places alike keep the
// order the page declares them in. An order set while fields are built is written as the page's `Tabs`.
import { PDF_FIELD_ROW_SLACK_PT } from './limits';

/** How a page orders its fields: as declared (its annotations' order), by rows or by columns. */
export type PdfTabOrder = 'declared' | 'rows' | 'columns';

/** A place by its box in page space: left, bottom, right, top. */
type Placed = { readonly rect: readonly [number, number, number, number] };

/**
 * `places` gathered into lines along `across` (the larger first where `descending`), a line starting wherever the
 * next place lies past the slack from the line's first; each line then read along `along`, ascending.
 */
function lines<Place extends Placed>(
  places: readonly Place[],
  across: (place: Place) => number,
  descending: boolean,
  along: (place: Place) => number,
): Place[] {
  const sign = descending ? -1 : 1;
  const sorted = places.toSorted((a, b) => sign * (across(a) - across(b)));
  const gathered: Place[][] = [];
  for (const place of sorted) {
    const line = gathered.at(-1);
    const first = line?.[0];
    if (line && first && Math.abs(across(place) - across(first)) <= PDF_FIELD_ROW_SLACK_PT)
      line.push(place);
    else gathered.push([place]);
  }
  return gathered.flatMap((line) => line.toSorted((a, b) => along(a) - along(b)));
}

const left = (place: Placed) => place.rect[0];
const top = (place: Placed) => place.rect[3];
const down = (place: Placed) => -place.rect[3];

export const FieldTabOrder = {
  /** A page's order from its `Tabs` name: `R` rows, `C` columns; structure (`S`), none or any other is declared. */
  of: (tabs: string | null): PdfTabOrder =>
    tabs === 'R' ? 'rows' : tabs === 'C' ? 'columns' : 'declared',

  /** `places`, in the declared order, put in `order`; a new list, places alike kept in their declared order. */
  sort: <Place extends Placed>(places: readonly Place[], order: PdfTabOrder): Place[] =>
    order === 'rows'
      ? lines(places, top, true, left)
      : order === 'columns'
        ? lines(places, left, false, down)
        : [...places],
} as const;

/** How a page's tab order is set while fields are built (building-fields.md "Tab order and calculation order"). */
export const PDF_TAB_ORDERS_SET = ['rows', 'columns', 'structure'] as const;
export type PdfTabOrderSet = (typeof PDF_TAB_ORDERS_SET)[number];

/** Each order set as the page's `Tabs` names it. */
const TABS_OF: Readonly<Record<PdfTabOrderSet, 'R' | 'C' | 'S'>> = {
  rows: 'R',
  columns: 'C',
  structure: 'S',
};

export const PageTabOrders = {
  /** The `Tabs` name an order set writes. */
  tabs: (set: PdfTabOrderSet): 'R' | 'C' | 'S' => TABS_OF[set],
  /** An order set as a page's entry holds it; null where it is none. */
  parse: (value: unknown): PdfTabOrderSet | null =>
    (PDF_TAB_ORDERS_SET as readonly unknown[]).includes(value) ? (value as PdfTabOrderSet) : null,
} as const;
