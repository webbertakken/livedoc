'use client';

// What changes a PDF page's pictures and shapes (docs/specs/035-pdf-documents/objects.md "Placing", "Pictures",
// "Shapes", "Arranging"): each act one live change, or several made as one changeset, and one step of this person's
// undo, counted and logged; a session that may not change page content writes nothing. An act on several objects is
// one step. What is added is selected with the Object tool in hand; what is deleted is let go.
import { useCallback, useMemo } from 'react';
import type * as Y from 'yjs';
import {
  AddedName,
  AddedPicture,
  AddedShape,
  ObjectEntry,
  ObjectKey,
  ObjectName,
  PdfChange,
  PdfChangeset,
  ShapeLook,
  type AddedShapeEntry,
  type ClipboardObject,
  type ObjectBounds,
  type ObjectPlace,
  type PageInfo,
  type PageObject,
  type ShapeLook as ShapeLookRead,
  type ShapeRestyle,
  type StampPicture,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import type { ObjectPlaceChange } from './pdf-object-gesture';
import { PdfObjectSelection } from './pdf-object-selection';
import type { PdfTextBoxTool } from './pdf-text-box-tool';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';

/** How a picture was added (objects.md "Telemetry and observability"). */
export type PictureAdding = 'Insert' | 'Drop' | 'Paste';

/** How objects came from a copy (objects.md "Arranging": Paste, Duplicate). */
export type ObjectCopying = 'pasted' | 'duplicated';

/** How several objects were placed at once by Format (objects.md "Arranging"). */
export type ObjectArrangeChange = 'aligned' | 'distributed' | 'matched';

/** One object and the place it is given. */
export type ObjectPlaced = { readonly object: PageObject; readonly place: ObjectPlace };

/** One object and the rank it is given in its page's draw order. */
export type ObjectOrdered = { readonly object: PageObject; readonly order: number };

// Each written out, so the telemetry dashboard's scan reads every event this can send.
const COUNT: Readonly<Record<ObjectPlaceChange | ObjectArrangeChange, () => void>> = {
  moved: () => track('Pdf', 'Changed', 'Object.Moved'),
  resized: () => track('Pdf', 'Changed', 'Object.Resized'),
  rotated: () => track('Pdf', 'Changed', 'Object.Rotated'),
  flipped: () => track('Pdf', 'Changed', 'Object.Flipped'),
  cropped: () => track('Pdf', 'Changed', 'Object.Cropped'),
  aligned: () => track('Pdf', 'Changed', 'Object.Aligned'),
  distributed: () => track('Pdf', 'Changed', 'Object.Distributed'),
  matched: () => track('Pdf', 'Changed', 'Object.Matched'),
};
const DELETED: Readonly<Record<PageObject['kind'], () => void>> = {
  picture: () => track('Pdf', 'Deleted', 'Picture'),
  shape: () => track('Pdf', 'Deleted', 'Shape'),
};
const ADDED: Readonly<Record<PictureAdding, () => void>> = {
  Insert: () => track('Pdf', 'Added', 'Picture'),
  Drop: () => track('Pdf', 'Added', 'PictureDropped'),
  Paste: () => track('Pdf', 'Added', 'PicturePasted'),
};

/** What an added shape's look is where its entry holds none of a property. */
export const ADDED_SHAPE_LOOK: ShapeLookRead = { lineWidth: 1, lineStyle: 'solid', opacity: 1 };

/** What the writes are made to: the open file's live changes, its pages and this person's undo. */
export type PdfObjectWriteLive = {
  readonly binding: { readonly doc: Y.Doc };
  readonly pages: readonly Pick<PageInfo, 'name'>[];
  readonly undo: Pick<PdfUndo, 'step'> | null;
};

export type PdfObjectWrites = {
  /** An object given `place`: whether anything changed. */
  readonly place: (
    page: number,
    object: PageObject,
    place: ObjectPlace,
    change: ObjectPlaceChange,
  ) => boolean;
  /** Several objects of a page each given its place, as one step: whether anything changed. */
  readonly placeEach: (
    page: number,
    placed: readonly ObjectPlaced[],
    change: ObjectPlaceChange | ObjectArrangeChange,
  ) => boolean;
  /** An object deleted. */
  readonly remove: (page: number, object: PageObject) => void;
  /** Several objects of a page deleted, as one step. */
  readonly removeEach: (page: number, objects: readonly PageObject[]) => void;
  /** A picture added in `box` of the page, selected with the tool in hand; the object, or null where not written. */
  readonly add: (
    page: number,
    picture: StampPicture,
    box: ObjectBounds,
    how: PictureAdding,
  ) => PageObject | null;
  /** A shape added as `entry` says, selected with the tool in hand; the object, or null where not written. */
  readonly addShape: (page: number, entry: AddedShapeEntry) => PageObject | null;
  /**
   * Copies of objects added to a page as one step, each at its order, selected with the tool in hand; the objects, or
   * null where not written (objects.md "Arranging": Paste, Duplicate).
   */
  readonly addCopies: (
    page: number,
    copies: readonly (ClipboardObject & { readonly order?: number })[],
    how: ObjectCopying,
  ) => readonly PageObject[] | null;
  /** A picture's description set, or taken away where empty: whether anything changed. */
  readonly describe: (page: number, object: PageObject, alt: string) => boolean;
  /** Another picture drawn in a picture's place: whether anything changed. */
  readonly replace: (page: number, object: PageObject, picture: StampPicture) => boolean;
  /** A path given `restyle` whole, what it lacks the file's own: whether anything changed. */
  readonly restyle: (page: number, object: PageObject, restyle: ShapeRestyle) => boolean;
  /** Several objects of a page each given its rank in the page's draw order, as one step: whether anything changed. */
  readonly orderEach: (page: number, ordered: readonly ObjectOrdered[]) => boolean;
};

/** What an object's entry holds now: its place, description, picture, restyle and order; null where it has none. */
function heldOf(
  doc: Y.Doc,
  page: PageInfo['name'],
  name: PageObject['name'],
): {
  place: ObjectPlace;
  alt?: string;
  picture?: StampPicture;
  restyle?: ShapeRestyle;
  order?: number;
} | null {
  const held = doc.getMap<Y.Map<unknown>>('objects').get(ObjectKey.of(page, name));
  const entry = held ? held.toJSON() : null;
  if (!AddedName.parse(name)) return ObjectEntry.parse(entry);
  const shape = AddedShape.parse(entry);
  if (!shape) return AddedPicture.parse(entry);
  const { place, look, order } = shape;
  return { place, restyle: look, ...(order === undefined ? {} : { order }) };
}

/**
 * The writes to the file `live` holds open. `writable`: whether this session may change page content (`pdfEdits`, as
 * the file's own permissions limit it); without it, nothing is written. `tool` and `selection`: the Object tool and
 * what it selects, taken in hand and selected for what is added, let go of what is deleted.
 */
export function usePdfObjectWrites(
  live: PdfObjectWriteLive | null,
  writable: boolean,
  { tool, selection }: { tool: PdfTextBoxTool; selection: PdfObjectSelection },
): PdfObjectWrites {
  /** The changes `made` for the page, as one step; whether they were written. */
  const write = useCallback(
    (page: number, made: (name: PageInfo['name'], doc: Y.Doc) => readonly (PdfChange | null)[]) => {
      const name = live?.pages[page]?.name;
      if (!live || !writable || !name) return false;
      const { doc } = live.binding;
      const changes = made(name, doc).filter((change): change is PdfChange => change !== null);
      if (changes.length === 0) return false;
      const apply = () => {
        const result = PdfChangeset.apply(doc, changes, PDF_LOCAL_ORIGIN);
        return result.ok ? null : result.refusal;
      };
      const refusal = live.undo ? live.undo.step({ page: name }, apply) : apply();
      if (refusal) debugLog(`[pdf] object-edit-failed page=${page + 1} reason=${refusal}`);
      return refusal === null;
    },
    [live, writable],
  );

  const placeEach = useCallback(
    (
      page: number,
      placed: readonly ObjectPlaced[],
      change: ObjectPlaceChange | ObjectArrangeChange,
    ) => {
      const written = write(page, (pageName, doc) =>
        placed.map(({ object, place }) =>
          // The place the live changes hold now; an entry that is no place is put over whole.
          PdfChange.placeObject(
            pageName,
            object.name,
            heldOf(doc, pageName, object.name)?.place ?? null,
            place,
          ),
        ),
      );
      if (!written) return false;
      COUNT[change]();
      for (const { object } of placed)
        debugLog(`[pdf] object-place page=${page + 1} kind=${object.kind} change=${change}`);
      return true;
    },
    [write],
  );

  const place = useCallback(
    (page: number, object: PageObject, next: ObjectPlace, change: ObjectPlaceChange) =>
      placeEach(page, [{ object, place: next }], change),
    [placeEach],
  );

  const removeEach = useCallback(
    (page: number, objects: readonly PageObject[]) => {
      const removed = write(page, (pageName) =>
        objects.map((object) => {
          const added = AddedName.parse(object.name);
          return added
            ? PdfChange.removeAddedObject(pageName, added)
            : PdfChange.removeObject(pageName, ObjectName.parse(object.name)!);
        }),
      );
      if (!removed) return;
      for (const object of objects) {
        DELETED[object.kind]();
        debugLog(`[pdf] object-place page=${page + 1} kind=${object.kind} change=deleted`);
      }
      // What is deleted is let go; the rest stays selected.
      const chosen = selection.get();
      const gone = new Set(objects.map(({ name }) => name));
      const now = chosen && chosen.page === page ? PdfObjectSelection.all(chosen) : [];
      const left = now.filter(({ name }) => !gone.has(name));
      if (left.length !== now.length) selection.set(PdfObjectSelection.of(page, left));
    },
    [write, selection],
  );

  const remove = useCallback(
    (page: number, object: PageObject) => removeEach(page, [object]),
    [removeEach],
  );

  const add = useCallback(
    (page: number, picture: StampPicture, box: ObjectBounds, how: PictureAdding) => {
      const name = AddedName.fresh();
      if (
        !write(page, (pageName) => [
          PdfChange.addPicture(pageName, name, AddedPicture.of(picture, box)),
        ])
      )
        return null;
      ADDED[how]();
      const object: PageObject = { name, kind: 'picture', bounds: box };
      tool.set(true);
      selection.set({ page, object });
      return object;
    },
    [write, tool, selection],
  );

  const addShape = useCallback(
    (page: number, entry: AddedShapeEntry) => {
      const name = AddedName.fresh();
      const read = AddedShape.parse(entry);
      if (!read || !write(page, (pageName) => [PdfChange.addShape(pageName, name, entry)]))
        return null;
      track('Pdf', 'Added', 'Shape');
      debugLog(`[pdf] shape-added kind=${entry.shape}`);
      const object: PageObject = {
        name,
        kind: 'shape',
        bounds: read.box,
        look: ShapeLook.restyled(ADDED_SHAPE_LOOK, read.look),
      };
      tool.set(true);
      selection.set({ page, object });
      return object;
    },
    [write, tool, selection],
  );

  const addCopies = useCallback(
    (
      page: number,
      copies: readonly (ClipboardObject & { readonly order?: number })[],
      how: ObjectCopying,
    ) => {
      const named = copies.map((entry) => ({ name: AddedName.fresh(), entry }));
      const written = write(page, (pageName) =>
        named.map(({ name, entry }) =>
          entry.kind === 'picture'
            ? PdfChange.addPicture(pageName, name, entry)
            : PdfChange.addShape(pageName, name, entry),
        ),
      );
      if (!written) return null;
      const objects = named.map(({ name, entry }): PageObject => {
        if (entry.kind === 'picture') return { name, kind: 'picture', bounds: entry.box };
        const read = AddedShape.parse(entry);
        return {
          name,
          kind: 'shape',
          bounds: read?.box ?? [0, 0, 0, 0],
          look: ShapeLook.restyled(ADDED_SHAPE_LOOK, read?.look ?? {}),
        };
      });
      if (how === 'pasted') track('Pdf', 'Added', 'ObjectsPasted');
      else track('Pdf', 'Duplicated', 'Objects');
      debugLog(`[pdf] objects-${how} page=${page + 1} count=${objects.length}`);
      tool.set(true);
      selection.set(PdfObjectSelection.of(page, objects));
      return objects;
    },
    [write, tool, selection],
  );

  const describe = useCallback(
    (page: number, object: PageObject, alt: string) => {
      const written = write(page, (pageName, doc) => [
        PdfChange.describeObject(pageName, object.name, heldOf(doc, pageName, object.name), alt),
      ]);
      if (written) track('Pdf', 'Changed', 'AltText');
      return written;
    },
    [write],
  );

  const replace = useCallback(
    (page: number, object: PageObject, picture: StampPicture) => {
      const written = write(page, (pageName, doc) => [
        PdfChange.replacePicture(
          pageName,
          object.name,
          heldOf(doc, pageName, object.name),
          picture,
        ),
      ]);
      if (written) track('Pdf', 'Changed', 'Object.Replaced');
      return written;
    },
    [write],
  );

  const restyle = useCallback(
    (page: number, object: PageObject, next: ShapeRestyle) => {
      const { name } = object;
      const written = write(page, (pageName, doc) => [
        PdfChange.restyleObject(pageName, name, heldOf(doc, pageName, name), next),
      ]);
      if (!written) return false;
      track('Pdf', 'Changed', 'Object.Restyled');
      debugLog(`[pdf] object-place page=${page + 1} kind=${object.kind} change=restyled`);
      return true;
    },
    [write],
  );

  const orderEach = useCallback(
    (page: number, ordered: readonly ObjectOrdered[]) => {
      const written = write(page, (pageName, doc) =>
        ordered.map(({ object, order }) =>
          PdfChange.orderObject(pageName, object.name, heldOf(doc, pageName, object.name), order),
        ),
      );
      if (!written) return false;
      track('Pdf', 'Changed', 'Object.Arranged');
      for (const { object } of ordered)
        debugLog(`[pdf] object-place page=${page + 1} kind=${object.kind} change=arranged`);
      return true;
    },
    [write],
  );

  return useMemo(
    () => ({
      ...{ place, placeEach, remove, removeEach, add, addShape, describe, replace, restyle },
      ...{ orderEach, addCopies },
    }),
    [
      place,
      placeEach,
      remove,
      removeEach,
      add,
      addShape,
      describe,
      replace,
      restyle,
      orderEach,
      addCopies,
    ],
  );
}
