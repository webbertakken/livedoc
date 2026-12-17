// The picture or shape selected with the Object tool (docs/specs/035-pdf-documents/objects.md "Selecting"): which,
// on which page, so the page that outlines it and Format's Flip and Rotate, which change it, agree though they live
// apart. Pure: a value and its listeners.
import type { PageObject } from '@livedoc/pdf-documents';

/** An object selected: its page, by index, and the object as read. */
export type PdfObjectChosen = { readonly page: number; readonly object: PageObject };

export type PdfObjectSelection = {
  readonly get: () => PdfObjectChosen | null;
  readonly set: (chosen: PdfObjectChosen | null) => void;
  readonly subscribe: (listener: () => void) => () => void;
};

export const PdfObjectSelection = {
  create: (): PdfObjectSelection => {
    let chosen: PdfObjectChosen | null = null;
    const listeners = new Set<() => void>();
    return {
      get: () => chosen,
      set: (next) => {
        if (
          next === chosen ||
          (next && chosen && next.page === chosen.page && next.object.index === chosen.object.index)
        )
          return;
        chosen = next;
        for (const listener of [...listeners]) listener();
      },
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
  },
} as const;
