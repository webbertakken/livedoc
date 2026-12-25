// The Index's table (docs/specs/013-workspace/explorer-designs.md "Index"): what each column sorts by, and what a
// list can be narrowed by with how many documents each choice holds. Pure.
import {
  DIMENSION_LABELS,
  editedCutoff,
  FIXED_VALUES,
  valueLabel,
  type EditedValue,
  type LensDimension,
} from '@livedoc/explorer-lens';
import { lensSubjectOf } from '../../lens/pane-lens';
import type { PaneDocument } from '../../views';

export const INDEX_COLUMNS = ['name', 'place', 'maker', 'changed'] as const;
export type IndexColumn = (typeof INDEX_COLUMNS)[number];
/** Null keeps the list's own order: newest change first, or best match first. */
export type IndexSort = { column: IndexColumn; descending: boolean } | null;

/** A column's first press sorts the way it is read: names from A, changes from the newest. */
export function nextSort(sort: IndexSort, column: IndexColumn): IndexSort {
  const first = column === 'changed';
  if (sort?.column !== column) return { column, descending: first };
  return sort.descending === first ? { column, descending: !first } : null;
}

export type IndexRowFacts = { document: PaneDocument; place: string; maker: string };

export function sortRows<R extends IndexRowFacts>(rows: readonly R[], sort: IndexSort): R[] {
  if (!sort) return [...rows];
  const by: Record<IndexColumn, (a: R, b: R) => number> = {
    name: (a, b) => a.document.name.localeCompare(b.document.name, 'en-GB', { numeric: true }),
    place: (a, b) => a.place.localeCompare(b.place, 'en-GB'),
    maker: (a, b) => a.maker.localeCompare(b.maker, 'en-GB'),
    changed: (a, b) => a.document.savedAt - b.document.savedAt,
  };
  const sign = sort.descending ? -1 : 1;
  // Equal rows keep the list's own order.
  return [...rows].sort((a, b) => sign * by[sort.column](a, b));
}

export type Facet = {
  dimension: LensDimension;
  label: string;
  values: { value: string; label: string; count: number }[];
};

const FACETS = ['kind', 'opens-in', 'edited'] as const;

/** The choices that would narrow the list: each held by some of its documents, never by all of them. */
export function facetsOf(docs: readonly PaneDocument[], viewerId: string, now: number): Facet[] {
  const subjects = docs.map((doc) => lensSubjectOf(doc, viewerId));
  return FACETS.map((dimension): Facet => {
    const matches = (value: string) => {
      if (dimension === 'edited') {
        const from = editedCutoff(value as EditedValue, now);
        return subjects.filter((s) => s.savedAt >= from).length;
      }
      const key = dimension === 'kind' ? 'kind' : 'opensIn';
      return subjects.filter((s) => s[key] === value).length;
    };
    return {
      dimension,
      label: DIMENSION_LABELS[dimension],
      values: FIXED_VALUES[dimension]
        .map((value) => ({ value, label: valueLabel(dimension, value, []), count: matches(value) }))
        .filter(({ count }) => count > 0 && count < docs.length),
    };
  }).filter((facet) => facet.values.length > 0);
}
