// Which fields built here are selected (docs/specs/035-pdf-documents/building-fields.md "Arranging fields": Several
// selected): a press selects one, ⇧ adds it or takes it out, a rectangle selects what it touches; what is selected
// is on one page, the first selected the key field. Pure.
import type { BuiltFieldId, PageName } from '@livedoc/pdf-documents';

/** The fields selected, the key field first. */
export type FieldPicks = readonly BuiltFieldId[];

/** Where each field stands: its page, or undefined where it is gone. */
type PageOf = (id: BuiltFieldId) => PageName | undefined;

/** Whether `picks` stand on the page `id` stands on. */
const samePage = (picks: FieldPicks, id: BuiltFieldId, pageOf: PageOf): boolean =>
  picks.length === 0 || pageOf(picks[0]!) === pageOf(id);

export const FieldPicks = {
  none: [] as FieldPicks,

  /** A press on `id`: it alone; with ⇧, added, or taken out where selected, on its page alone. */
  pressed: (picks: FieldPicks, id: BuiltFieldId, adding: boolean, pageOf: PageOf): FieldPicks => {
    if (!adding || !samePage(picks, id, pageOf)) return [id];
    return picks.includes(id) ? picks.filter((each) => each !== id) : [...picks, id];
  },

  /** A rectangle touching `ids`, all on one page: they alone; with ⇧, added to those of that page. */
  touched: (
    picks: FieldPicks,
    ids: readonly BuiltFieldId[],
    adding: boolean,
    pageOf: PageOf,
  ): FieldPicks => {
    const [first] = ids;
    if (first === undefined) return adding ? picks : FieldPicks.none;
    if (!adding || !samePage(picks, first, pageOf)) return [...ids];
    return [...picks, ...ids.filter((id) => !picks.includes(id))];
  },

  /** The picks still standing: a field deleted, here or by another, is selected no more. */
  standing: (picks: FieldPicks, pageOf: PageOf): FieldPicks => {
    const kept = picks.filter((id) => pageOf(id) !== undefined);
    return kept.length === picks.length ? picks : kept;
  },
} as const;
