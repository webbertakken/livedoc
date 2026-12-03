'use client';

// Filling a file's fields (docs/specs/035-pdf-documents/fields.md "Filling", "Share roles"): the values filled in
// LiveDoc, read as they change, and how a page's field sends one. Fields are filled in Reviewing and Editing, by a
// session that reviews: an Editor or a Participant; a Viewer and Viewing see the values and fill nothing.
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type * as Y from 'yjs';
import type { FieldValue, PageField, PageInfo } from '@livedoc/pdf-documents';
import { fillField, filledValues } from './pdf-field-fill';
import type { PdfFieldPlace } from './pdf-field-tabbing';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

/** What a page's fields are drawn and filled with (PdfPageFields). */
export type PdfPageFilling = {
  /** The values filled in LiveDoc, by field name. */
  readonly filled: ReadonlyMap<string, FieldValue>;
  /** Whether fields take values now: false shows only what the page cannot draw itself. */
  readonly filling: boolean;
  /** Sends a value a field was left with, as one step; false where it shows that value already. */
  readonly fill: (
    index: number,
    field: PageField,
    value: FieldValue['value'],
    shown: FieldValue['value'],
  ) => boolean;
  /** Gives the pages the keys back: a single-line field accepted with Enter, or left with Escape. */
  readonly leave: () => void;
  /** Whether fillable fields are tinted and required ones outlined (Highlight fields). */
  readonly highlight: boolean;
  /** Tab or ⇧Tab in the field at `from`: true where another field takes the keys, false for the page's own. */
  readonly tab: (from: PdfFieldPlace & { readonly name: string }, back: boolean) => boolean;
};

const NONE: ReadonlyMap<string, FieldValue> = new Map();

/** The values filled, read again only when the field values change. */
function filledStore(doc: Y.Doc) {
  let held = filledValues(doc);
  return {
    subscribe: (listener: () => void) => {
      const root = doc.getMap('fieldValues');
      const changed = () => {
        held = filledValues(doc);
        listener();
      };
      root.observeDeep(changed);
      return () => root.unobserveDeep(changed);
    },
    get: () => held,
  };
}
const neverChanges = () => () => {};

export function usePdfFieldFilling({
  ready,
  marking,
  author,
  authorKey,
  focusPages,
  highlight,
  tab,
}: {
  ready: Ready | null;
  // Whether this session changes what Reviewing changes, in a mode that does (editing-modes.md).
  marking: boolean;
  // Who fills: the change's author (fields.md "Who filled what").
  author: string;
  // The adder key of who fills, stamped on each value (fields.md "Together"); null for none.
  authorKey: string | null;
  focusPages: () => void;
  highlight: boolean;
  tab: PdfPageFilling['tab'];
}): PdfPageFilling | null {
  const doc = ready?.binding.doc ?? null;
  // The values, read again only when the field values change.
  const store = useMemo(() => (doc ? filledStore(doc) : null), [doc]);
  const filled = useSyncExternalStore(
    store?.subscribe ?? neverChanges,
    store?.get ?? (() => NONE),
    () => NONE,
  );
  const pages = ready?.pages ?? null;
  const fill = useCallback<PdfPageFilling['fill']>(
    (index, field, value, shown) => {
      const page: PageInfo | undefined = pages?.[index];
      if (!ready || !marking || !page) return false;
      return fillField({ ready, page, field, value, shown, by: author, byKey: authorKey });
    },
    [ready, marking, pages, author, authorKey],
  );
  return useMemo(
    () => (ready ? { filled, filling: marking, fill, leave: focusPages, highlight, tab } : null),
    [ready, filled, marking, fill, focusPages, highlight, tab],
  );
}
