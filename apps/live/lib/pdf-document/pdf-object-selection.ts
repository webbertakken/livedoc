// The pictures and shapes selected with the Object tool (docs/specs/035-pdf-documents/objects.md "Selecting": Several
// selected): which, on which page, so the page that outlines them and Format, which changes them, agree though they
// live apart. The key object is the one selected first; several are all on one page. Pure: a value and its
// listeners.
import type { PageObject } from '@livedoc/pdf-documents';

/** What is selected: its page, by index, the key object as read, and every object selected, the key one first. */
export type PdfObjectChosen = {
  readonly page: number;
  readonly object: PageObject;
  /** Every object selected, the key one first; absent where it is the key one alone. */
  readonly objects?: readonly PageObject[];
};

export type PdfObjectSelection = {
  readonly get: () => PdfObjectChosen | null;
  readonly set: (chosen: PdfObjectChosen | null) => void;
  readonly subscribe: (listener: () => void) => () => void;
};

/** Every object selected, the key one first. */
const allOf = (chosen: PdfObjectChosen): readonly PageObject[] => chosen.objects ?? [chosen.object];

/** Whether two selections name the same objects on the same page, in the same order. */
const same = (a: PdfObjectChosen, b: PdfObjectChosen): boolean => {
  const [left, right] = [allOf(a), allOf(b)];
  return (
    a.page === b.page &&
    left.length === right.length &&
    left.every((object, at) => object.name === right[at]!.name)
  );
};

export const PdfObjectSelection = {
  create: (): PdfObjectSelection => {
    let chosen: PdfObjectChosen | null = null;
    const listeners = new Set<() => void>();
    return {
      get: () => chosen,
      set: (next) => {
        if (next === chosen || (next && chosen && same(next, chosen))) return;
        chosen = next;
        for (const listener of [...listeners]) listener();
      },
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
  },

  /** Every object selected, the key one first. */
  all: allOf,

  /** The object selected where it is the only one; null with none or several. */
  one: (chosen: PdfObjectChosen | null): PdfObjectChosen | null =>
    chosen && allOf(chosen).length === 1 ? chosen : null,

  /** A selection of `objects` on `page`, the first the key one; null where there are none. */
  of: (page: number, objects: readonly PageObject[]): PdfObjectChosen | null => {
    const [object] = objects;
    if (!object) return null;
    return objects.length === 1 ? { page, object } : { page, object, objects };
  },

  /**
   * `chosen` with `object` of `page` added, or taken out where it is selected (objects.md "Several selected": ⇧ with a
   * press); on another page, that object alone. Null where nothing is left.
   */
  toggled: (
    chosen: PdfObjectChosen | null,
    page: number,
    object: PageObject,
  ): PdfObjectChosen | null => {
    if (!chosen || chosen.page !== page) return { page, object };
    const now = allOf(chosen);
    const kept = now.filter((each) => each.name !== object.name);
    return PdfObjectSelection.of(page, kept.length === now.length ? [...now, object] : kept);
  },
} as const;
