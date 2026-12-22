'use client';

// Filling a file's fields (docs/specs/035-pdf-documents/fields.md "Filling", "Share roles"): the values filled in
// LiveDoc, read as they change, and how a page's field sends one. Fields are filled in Reviewing and Editing, by a
// session that reviews: an Editor or a Participant; a Viewer and Viewing see the values and fill nothing. A picture
// field takes a picture chosen, kept and held for the document first ("Picture fields"), where files are stored.
import { useCallback, useMemo, useRef, useSyncExternalStore } from 'react';
import type * as Y from 'yjs';
import type { FieldPicture, FieldValue, PageField, PageInfo } from '@livedoc/pdf-documents';
import { startPdfEngineWorker } from './pdf-engine-client';
import { browserPictureDrawing } from './custom-stamp-drawing';
import type { PictureDrawing } from './custom-stamp-picture';
import { fillField, filledValues, shownValue } from './pdf-field-fill';
import {
  choosePictureFile,
  FIELD_PICTURE_COPY,
  keepFieldPicture,
  type FieldPictureSend,
} from './pdf-field-picture';
import type { PdfFieldPlace } from './pdf-field-tabbing';
import type { PdfRememberedEntries } from './usePdfRememberedEntries';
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
    picture?: FieldPicture,
  ) => boolean;
  /** Asks for a picture and fills the picture field with it; null where no picture may be sent (no file storage). */
  readonly choosePicture: ((index: number, field: PageField) => Promise<void>) | null;
  /** Gives the pages the keys back: a single-line field accepted with Enter, or left with Escape. */
  readonly leave: () => void;
  /** Whether fillable fields are tinted and required ones outlined (Highlight fields). */
  readonly highlight: boolean;
  /** Remembered entries: what is offered on a text field, and keeping what it was left with (fields.md "Filling"). */
  readonly remembered: PdfRememberedEntries;
  /** Tab or ⇧Tab in the field at `from`: true where another field takes the keys, false for the page's own. */
  readonly tab: (from: PdfFieldPlace & { readonly name: string }, back: boolean) => boolean;
};

const NONE: ReadonlyMap<string, FieldValue> = new Map();

/** Nothing offered and nothing kept: where no remembered entries are asked. */
export const NOTHING_REMEMBERED: PdfRememberedEntries = {
  offered: () => undefined,
  remember: () => {},
};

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
  remembered = NOTHING_REMEMBERED,
  tab,
  sendPicture,
  onProblem,
  drawing,
  choose,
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
  remembered?: PdfRememberedEntries;
  tab: PdfPageFilling['tab'];
  // Sends a picture's bytes for the document; null where the deployment stores no files.
  sendPicture: FieldPictureSend | null;
  onProblem: (problem: string | null) => void;
  // The browser's drawing of a picture, and its file picker (tests hand their own). The picker is no default
  // parameter: a bundler inlines a function used once into its default, a new one every render, and the fields'
  // filling with it, which draws every page again.
  drawing?: PictureDrawing<unknown>;
  choose?: () => Promise<Uint8Array<ArrayBuffer> | null>;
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
    (index, field, value, shown, picture) => {
      const page: PageInfo | undefined = pages?.[index];
      if (!ready || !marking || !page) return false;
      return fillField({ ready, page, field, value, picture, shown, by: author, byKey: authorKey });
    },
    [ready, marking, pages, author, authorKey],
  );
  // The drawing is made once it is first needed: it starts an engine of its own only for a PDF chosen.
  const drawn = useRef<PictureDrawing<unknown> | null>(drawing ?? null);
  const choosePicture = useCallback(
    async (index: number, field: PageField) => {
      if (!sendPicture) return;
      const bytes = await (choose ?? choosePictureFile)();
      if (!bytes) return;
      drawn.current ??= browserPictureDrawing(startPdfEngineWorker) as PictureDrawing<unknown>;
      const kept = await keepFieldPicture(bytes, drawn.current, sendPicture);
      if (!kept.ok) return onProblem(FIELD_PICTURE_COPY[kept.reason]);
      onProblem(null);
      // The value it shows now is read as the picture lands, never from before it was chosen.
      const shown = shownValue(filledValues(ready!.binding.doc), field);
      fill(index, field, '', shown, kept.picture);
    },
    [sendPicture, choose, onProblem, fill, ready],
  );
  const picturing = sendPicture && marking ? choosePicture : null;
  return useMemo(
    () =>
      ready
        ? {
            filled,
            filling: marking,
            fill,
            choosePicture: picturing,
            leave: focusPages,
            highlight,
            remembered,
            tab,
          }
        : null,
    [ready, filled, marking, fill, picturing, focusPages, highlight, remembered, tab],
  );
}
