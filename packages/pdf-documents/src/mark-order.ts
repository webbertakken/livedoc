// The order of a page's marks (docs/specs/035-pdf-documents/marks.md "Changing a mark": Arrange): every mark stands
// at a rank, one the file draws as it arrived at its place among the page's marks LiveDoc reads, one LiveDoc draws
// from PDF_MARK_MADE_RANK on in the order they were made, then by id; a mark given an order stands at it instead. And
// Format > Arrange's steps as the orders each gives, with the file's own marks a step passes taken as LiveDoc's, so
// LiveDoc draws them in order. Pure; the steps are the objects' own (object-order.ts).
import { PDF_MARK_MADE_RANK } from './limits';
import type { Mark } from './mark';
import { ObjectOrder, type ObjectOrderStep, type OrderedObject } from './object-order';

/** Made first, then by id. */
const madeFirst = (a: Mark, b: Mark): number =>
  a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The marks LiveDoc draws on one page as the order reckons them: each from PDF_MARK_MADE_RANK, as made. */
const reckoned = (marks: readonly Mark[]): OrderedObject<string>[] =>
  [...marks].sort(madeFirst).map((mark, at) => ({
    name: mark.id,
    own: PDF_MARK_MADE_RANK + at,
    ...(mark.order === undefined ? {} : { order: mark.order }),
  }));

/** What an Arrange step gives: each mark's new order, and the file's own marks it takes as LiveDoc's. */
export type MarkArranged = {
  readonly orders: ReadonlyMap<string, number>;
  readonly taken: readonly string[];
};

export const MarkOrder = {
  /** The marks LiveDoc draws, each page's lowest rank first, the pages as they first come. */
  drawn: (marks: readonly Mark[]): Mark[] => {
    const pages = new Map<string, Mark[]>();
    for (const mark of marks) {
      const list = pages.get(mark.page);
      if (list) list.push(mark);
      else pages.set(mark.page, [mark]);
    }
    return [...pages.values()].flatMap((list) => {
      const byId = new Map(list.map((mark) => [mark.id, mark]));
      return ObjectOrder.sorted(reckoned(list)).map(({ name }) => byId.get(name)!);
    });
  },

  /**
   * What `step` gives the marks of `ids` on a page: `live`, the marks LiveDoc draws there, and `file`, the file's own
   * it still draws, in the order the file lists them (none where the session may not take them). A file's own mark
   * among `ids` is taken, and so is each one left ranking above a mark LiveDoc draws, held at its own rank. Null
   * where they already stand there.
   */
  arrange: (
    live: readonly Mark[],
    file: readonly Mark[],
    ids: readonly string[],
    step: ObjectOrderStep,
  ): MarkArranged | null => {
    const own: OrderedObject<string>[] = file.map((mark, at) => ({ name: mark.id, own: at }));
    const all = [...own, ...reckoned(live)];
    const orders = ObjectOrder.steps(all, ids, step, PDF_MARK_MADE_RANK);
    if (!orders) return null;
    const fileIds = new Set(file.map(({ id }) => id));
    const after = all.map((object) => ({
      ...object,
      order: orders.get(object.name) ?? object.order,
    }));
    // A step that leaves every mark where it stood among the others changes nothing.
    const names = (list: readonly OrderedObject<string>[]) =>
      ObjectOrder.sorted(list)
        .map(({ name }) => name)
        .join(' ');
    if (names(after) === names(all)) return null;
    const drawnHere = after.filter(({ name }) => !fileIds.has(name) || orders.has(name));
    const lowest = Math.min(...drawnHere.map(ObjectOrder.rank));
    const passed = after.filter(
      ({ name, own: rank }) => fileIds.has(name) && !orders.has(name) && rank > lowest,
    );
    const ordered = new Map(orders);
    for (const { name, own: rank } of passed) ordered.set(name, rank);
    return {
      orders: ordered,
      taken: [...fileIds].filter((id) => ordered.has(id)),
    };
  },
} as const;
