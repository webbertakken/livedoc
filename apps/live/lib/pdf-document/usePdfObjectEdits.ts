'use client';

// The pictures and shapes placed, described, replaced, restyled and deleted, and the pictures added
// (docs/specs/035-pdf-documents/objects.md "Placing", "Pictures", "Together"): every object's edit the live changes
// hold, whoever made it, told to the engine with the bytes of each picture it names, read once a key; the engine draws
// each, and each page whose edits changed has its drawing count moved on, so it, its tiles and its thumbnail are drawn
// again. Each change is one live change and one step of this person's undo, counted and logged. The Object tool, the
// object selected and whether it is in cropping live here too, so the toolbar, Format and the pages agree. What was changed belongs to its
// engine: another file, another engine, nothing placed.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import {
  AddedName,
  AddedPicture,
  AddedShape,
  ObjectEntry,
  ObjectKey,
  ObjectName,
  ObjectPlace,
  PdfChange,
  PdfLiveChanges,
  type AddedObjectEdit,
  type AddedShapeEntry,
  type ObjectBounds,
  type ObjectEdit,
  type PageInfo,
  type PageObject,
  type PdfEngine,
  type ShapeRestyle,
  ShapeLook,
  type ShapeLook as ShapeLookRead,
  type StampPicture,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import type { ReadPicture } from './download-pdf';
import type { ObjectPlaceChange } from './pdf-object-gesture';
import { PdfObjectSelection } from './pdf-object-selection';
import { PdfTextBoxTool } from './pdf-text-box-tool';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';

type Engine = Pick<PdfEngine, 'showObjectEdits'>;

/** What the edits are read from and written to: the open file's engine, its live changes, pages and undo. */
export type PdfObjectLive = {
  readonly engine: Engine;
  readonly binding: { readonly doc: Y.Doc };
  readonly pages: readonly Pick<PageInfo, 'name'>[];
  readonly undo: Pick<PdfUndo, 'step'> | null;
};

/** An object's name: one of the file's by its index in the page, or a picture added by its own. */
export type PdfObjectName = PageObject['name'];

/** An object's key among the edits: its page's index and its name. */
export const objectKey = (page: number, name: PdfObjectName): string => `${page}:${name}`;

/** How a picture was added (objects.md "Telemetry and observability"). */
export type PictureAdding = 'Insert' | 'Drop' | 'Paste';

// Each written out, so the telemetry dashboard's scan reads every event this can send.
const COUNT: Readonly<Record<ObjectPlaceChange, () => void>> = {
  moved: () => track('Pdf', 'Changed', 'Object.Moved'),
  resized: () => track('Pdf', 'Changed', 'Object.Resized'),
  rotated: () => track('Pdf', 'Changed', 'Object.Rotated'),
  flipped: () => track('Pdf', 'Changed', 'Object.Flipped'),
  cropped: () => track('Pdf', 'Changed', 'Object.Cropped'),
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

export type PdfObjectEdits = {
  /** How many times each page, by index, was drawn again for its objects' edits. */
  readonly drawings: ReadonlyMap<number, number>;
  /** Each object's place, by `objectKey`: none for one as the file has it. */
  readonly places: ReadonlyMap<string, ObjectPlace>;
  /** The objects deleted, by `objectKey`. */
  readonly removed: ReadonlySet<string>;
  /** Each picture's description as edited, by `objectKey`: none where the file's own stands. */
  readonly alts: ReadonlyMap<string, string>;
  /** The pictures added, by page index, in the order they draw: each placed about its box. */
  readonly added: ReadonlyMap<number, readonly PageObject[]>;
  /** Each picture drawn in another's place, or added, by `objectKey`: its blob. */
  readonly pictures: ReadonlyMap<string, StampPicture>;
  /** Each path's restyle, by `objectKey`: none where the file's own look stands. */
  readonly restyles: ReadonlyMap<string, ShapeRestyle>;
  /** Each object's rank in its page's draw order, by `objectKey`: none where it stands at its own. */
  readonly orders: ReadonlyMap<string, number>;
  /** Whether the Object tool is in hand. */
  readonly tool: PdfTextBoxTool;
  /** The object selected with it. */
  readonly selection: PdfObjectSelection;
  /** Whether the picture selected is in cropping: its handles cut its sides (objects.md "Pictures": Crop). */
  readonly cropping: PdfTextBoxTool;
  /** An object given `place`: whether anything changed. */
  readonly place: (
    page: number,
    object: PageObject,
    place: ObjectPlace,
    change: ObjectPlaceChange,
  ) => boolean;
  /** An object deleted. */
  readonly remove: (page: number, object: PageObject) => void;
  /** A picture added in `box` of the page, selected with the tool in hand; the object, or null where not written. */
  readonly add: (
    page: number,
    picture: StampPicture,
    box: ObjectBounds,
    how: PictureAdding,
  ) => PageObject | null;
  /** A shape added as `entry` says, selected with the tool in hand; the object, or null where not written. */
  readonly addShape: (page: number, entry: AddedShapeEntry) => PageObject | null;
  /** A picture's description set, or taken away where empty: whether anything changed. */
  readonly describe: (page: number, object: PageObject, alt: string) => boolean;
  /** Another picture drawn in a picture's place: whether anything changed. */
  readonly replace: (page: number, object: PageObject, picture: StampPicture) => boolean;
  /** A path given `restyle` whole, what it lacks the file's own: whether anything changed. */
  readonly restyle: (page: number, object: PageObject, restyle: ShapeRestyle) => boolean;
  /** An object given `order`, its rank in its page's draw order (objects.md "Arranging"): whether anything changed. */
  readonly order: (page: number, object: PageObject, order: number) => boolean;
};

type Shown = Pick<
  PdfObjectEdits,
  'drawings' | 'places' | 'removed' | 'alts' | 'added' | 'pictures' | 'restyles' | 'orders'
> & {
  readonly engine: Engine | null;
};

const shownFor = (engine: Engine | null): Shown => ({
  engine,
  drawings: new Map(),
  places: new Map(),
  removed: new Set(),
  alts: new Map(),
  added: new Map(),
  pictures: new Map(),
  restyles: new Map(),
  orders: new Map(),
});

/** What an added shape's look is where its entry holds none of a property. */
const ADDED_LOOK: ShapeLookRead = { lineWidth: 1, lineStyle: 'solid', opacity: 1 };

/** An entry's properties as the live changes hold it now; null where there is none. */
function entryOf(doc: Y.Doc, page: PageInfo['name'], name: PdfObjectName): unknown {
  const held = doc.getMap<Y.Map<unknown>>('objects').get(ObjectKey.of(page, name));
  return held ? held.toJSON() : null;
}

/** What an object's entry holds now: its place, its description and its picture; null where it has none. */
function heldOf(
  doc: Y.Doc,
  page: PageInfo['name'],
  name: PdfObjectName,
): {
  place: ObjectPlace;
  alt?: string;
  picture?: StampPicture;
  restyle?: ShapeRestyle;
  order?: number;
} | null {
  const entry = entryOf(doc, page, name);
  if (!AddedName.parse(name)) return ObjectEntry.parse(entry);
  const shape = AddedShape.parse(entry);
  return shape
    ? {
        place: shape.place,
        restyle: shape.look,
        ...(shape.order === undefined ? {} : { order: shape.order }),
      }
    : AddedPicture.parse(entry);
}

/**
 * The edits of the file `live` holds open. `writable`: whether this session may change page content (`pdfEdits`, as
 * the file's own permissions limit it); without it, nothing is written. `readPicture` reads a picture's bytes by its
 * key; without it, no picture an edit names is drawn.
 */
export function usePdfObjectEdits(
  live: PdfObjectLive | null,
  writable: boolean,
  readPicture?: ReadPicture,
): PdfObjectEdits {
  const engine = live?.engine ?? null;
  const [shown, setShown] = useState<Shown>(() => shownFor(engine));
  const [tool] = useState(PdfTextBoxTool.create);
  const [selection] = useState(PdfObjectSelection.create);
  const [cropping] = useState(PdfTextBoxTool.create);
  // What each page's edits were when the engine was last told, to draw again only the pages that changed.
  const toldPages = useRef(new Map<number, string>());
  const told = useRef(0);
  // The keys whose bytes the engine was last handed: handed again only when they change.
  const toldKeys = useRef<string | null>(null);
  // Each picture read once a key while the file is open; one that failed is read again when next named.
  const reading = useRef(new Map<string, Promise<Uint8Array | null>>());
  // The latest way to read a picture: a new one each render tells the engine nothing new.
  const reader = useRef(readPicture);
  useEffect(() => {
    reader.current = readPicture;
  }, [readPicture]);

  const tell = useCallback(() => {
    if (!live) return () => {};
    const { doc } = live.binding;
    const indexOf = new Map(live.pages.map(({ name }, index) => [name, index]));
    const edits: ObjectEdit[] = PdfLiveChanges.objectEdits(doc).flatMap(
      ({ page, object, ...edit }) => {
        const index = indexOf.get(page);
        return index === undefined
          ? []
          : [{ ...edit, page: index, object: ObjectName.index(object) }];
      },
    );
    // The pictures added draw first, then the shapes added (objects.md "Shapes": In the file).
    const added: AddedObjectEdit[] = [
      ...PdfLiveChanges.addedPictures(doc),
      ...PdfLiveChanges.addedShapes(doc),
    ].flatMap((each) => {
      const index = indexOf.get(each.page);
      return index === undefined ? [] : [{ ...each, page: index }];
    });
    const byPage = new Map<number, unknown[]>();
    for (const edit of [...edits, ...added]) {
      const list = byPage.get(edit.page);
      if (list) list.push(edit);
      else byPage.set(edit.page, [edit]);
    }
    const pages = new Map([...byPage].map(([page, each]) => [page, JSON.stringify(each)]));
    const changed = [...new Set([...toldPages.current.keys(), ...pages.keys()])].filter(
      (page) => toldPages.current.get(page) !== pages.get(page),
    );
    if (changed.length === 0) return () => {};
    toldPages.current = pages;
    const places = new Map<string, ObjectPlace>();
    const removed = new Set<string>();
    const alts = new Map<string, string>();
    const pictures = new Map<string, StampPicture>();
    const restyles = new Map<string, ShapeRestyle>();
    const orders = new Map<string, number>();
    for (const { page, object, place, alt, picture, restyle, order } of edits) {
      const key = objectKey(page, ObjectName.of(object));
      if (!place) removed.add(key);
      else if (!ObjectPlace.isOwn(place)) places.set(key, place);
      if (alt) alts.set(key, alt);
      if (picture) pictures.set(key, picture);
      if (restyle) restyles.set(key, restyle);
      if (order !== undefined) orders.set(key, order);
    }
    const addedObjects = new Map<number, PageObject[]>();
    for (const each of added) {
      const { page, name, box, place } = each;
      const key = objectKey(page, name);
      if (!ObjectPlace.isOwn(place)) places.set(key, place);
      if (each.order !== undefined) orders.set(key, each.order);
      let object: PageObject;
      if ('picture' in each) {
        if (each.alt) alts.set(key, each.alt);
        pictures.set(key, each.picture);
        object = { name, kind: 'picture', bounds: box };
      } else {
        // Its look is all its own: held as a restyle, so a restyle sets over it.
        restyles.set(key, each.look);
        object = {
          name,
          kind: 'shape',
          bounds: box,
          look: ShapeLook.restyled(ADDED_LOOK, each.look),
        };
      }
      const list = addedObjects.get(page);
      if (list) list.push(object);
      else addedObjects.set(page, [object]);
    }
    const own = (before: Shown) => (before.engine === live.engine ? before : shownFor(live.engine));
    setShown((before) => ({
      ...own(before),
      places,
      removed,
      alts,
      added: addedObjects,
      pictures,
      restyles,
      orders,
    }));
    const now = (told.current += 1);
    let gone = false;
    void (async () => {
      const keys = [...new Set([...pictures.values()].map(({ key }) => key))].sort();
      const named = keys.join(',');
      // The bytes are handed again only when the pictures named change; the engine keeps the last handed.
      const bytes =
        named === toldKeys.current
          ? undefined
          : await readPictures(keys, reader.current, reading.current);
      if (gone || now !== told.current) return;
      // Handed whole, the same keys are not handed again; with one missing, they are read again next time.
      if (bytes && bytes.size === keys.length) toldKeys.current = named;
      await live.engine.showObjectEdits(edits, added, bytes);
      if (gone || now !== told.current) return;
      setShown((before) => {
        const drawings = new Map(own(before).drawings);
        for (const page of changed) drawings.set(page, (drawings.get(page) ?? 0) + 1);
        return { ...own(before), drawings };
      });
    })().catch((error: unknown) => {
      debugLog(`[pdf] object-edit-failed page=${(changed[0] ?? 0) + 1} reason=engine`, error);
    });
    return () => {
      gone = true;
    };
  }, [live]);

  // Every edit the live changes hold, drawn as it lands, whoever made it.
  useEffect(() => {
    if (!live) return undefined;
    const roots = [live.binding.doc.getMap('objects'), live.binding.doc.getMap('removed')];
    let stop = tell();
    const tellNow = () => {
      stop = tell();
    };
    for (const root of roots) root.observeDeep(tellNow);
    return () => {
      stop();
      for (const root of roots) root.unobserveDeep(tellNow);
      toldPages.current = new Map();
      toldKeys.current = null;
      reading.current = new Map();
      selection.set(null);
    };
  }, [live, tell, selection]);

  const write = useCallback(
    (page: number, change: (name: PageInfo['name']) => PdfChange | null): boolean => {
      const name = live?.pages[page]?.name;
      if (!live || !writable || !name) return false;
      const made = change(name);
      if (!made) return false;
      const { doc } = live.binding;
      const apply = () => PdfChange.apply(doc, made, PDF_LOCAL_ORIGIN);
      const refusal = live.undo ? live.undo.step({ page: name }, apply) : apply();
      if (refusal) debugLog(`[pdf] object-edit-failed page=${page + 1} reason=${refusal}`);
      return refusal === null;
    },
    [live, writable],
  );

  const place = useCallback(
    (page: number, object: PageObject, next: ObjectPlace, change: ObjectPlaceChange) => {
      const doc = live?.binding.doc;
      const written = write(page, (pageName) => {
        // The place the live changes hold now; an entry that is no place is put over whole.
        const before = doc ? (heldOf(doc, pageName, object.name)?.place ?? null) : null;
        return PdfChange.placeObject(pageName, object.name, before, next);
      });
      if (!written) return false;
      COUNT[change]();
      debugLog(`[pdf] object-place page=${page + 1} kind=${object.kind} change=${change}`);
      return true;
    },
    [live, write],
  );

  const remove = useCallback(
    (page: number, object: PageObject) => {
      const added = AddedName.parse(object.name);
      const removed = write(page, (name) =>
        added
          ? PdfChange.removeAddedObject(name, added)
          : PdfChange.removeObject(name, ObjectName.parse(object.name)!),
      );
      if (!removed) return;
      DELETED[object.kind]();
      debugLog(`[pdf] object-place page=${page + 1} kind=${object.kind} change=deleted`);
      if (selection.get()?.object.name === object.name) selection.set(null);
    },
    [write, selection],
  );

  const add = useCallback(
    (page: number, picture: StampPicture, box: ObjectBounds, how: PictureAdding) => {
      const name = AddedName.fresh();
      if (
        !write(page, (pageName) =>
          PdfChange.addPicture(pageName, name, AddedPicture.of(picture, box)),
        )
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
      if (!read || !write(page, (pageName) => PdfChange.addShape(pageName, name, entry)))
        return null;
      track('Pdf', 'Added', 'Shape');
      debugLog(`[pdf] shape-added kind=${entry.shape}`);
      const object: PageObject = {
        name,
        kind: 'shape',
        bounds: read.box,
        look: ShapeLook.restyled(ADDED_LOOK, read.look),
      };
      tool.set(true);
      selection.set({ page, object });
      return object;
    },
    [write, tool, selection],
  );

  const describe = useCallback(
    (page: number, object: PageObject, alt: string) => {
      const doc = live?.binding.doc;
      const written = write(page, (pageName) =>
        PdfChange.describeObject(
          pageName,
          object.name,
          doc ? heldOf(doc, pageName, object.name) : null,
          alt,
        ),
      );
      if (written) track('Pdf', 'Changed', 'AltText');
      return written;
    },
    [live, write],
  );

  const replace = useCallback(
    (page: number, object: PageObject, picture: StampPicture) => {
      const doc = live?.binding.doc;
      const written = write(page, (pageName) =>
        PdfChange.replacePicture(
          pageName,
          object.name,
          doc ? heldOf(doc, pageName, object.name) : null,
          picture,
        ),
      );
      if (written) track('Pdf', 'Changed', 'Object.Replaced');
      return written;
    },
    [live, write],
  );

  const restyle = useCallback(
    (page: number, object: PageObject, next: ShapeRestyle) => {
      const doc = live?.binding.doc;
      const { name } = object;
      const written = write(page, (pageName) =>
        PdfChange.restyleObject(pageName, name, doc ? heldOf(doc, pageName, name) : null, next),
      );
      if (!written) return false;
      track('Pdf', 'Changed', 'Object.Restyled');
      debugLog(`[pdf] object-place page=${page + 1} kind=${object.kind} change=restyled`);
      return true;
    },
    [live, write],
  );

  const order = useCallback(
    (page: number, object: PageObject, next: number) => {
      const doc = live?.binding.doc;
      const { name } = object;
      const written = write(page, (pageName) =>
        PdfChange.orderObject(pageName, name, doc ? heldOf(doc, pageName, name) : null, next),
      );
      if (!written) return false;
      track('Pdf', 'Changed', 'Object.Arranged');
      debugLog(`[pdf] object-place page=${page + 1} kind=${object.kind} change=arranged`);
      return true;
    },
    [live, write],
  );

  const nothing = useMemo(() => shownFor(engine), [engine]);
  const current = shown.engine === engine ? shown : nothing;
  return useMemo(
    () => ({
      drawings: current.drawings,
      places: current.places,
      removed: current.removed,
      alts: current.alts,
      added: current.added,
      pictures: current.pictures,
      restyles: current.restyles,
      orders: current.orders,
      ...{
        tool,
        selection,
        cropping,
        place,
        remove,
        add,
        addShape,
        describe,
        replace,
        restyle,
        order,
      },
    }),
    [
      current,
      tool,
      selection,
      cropping,
      place,
      remove,
      add,
      addShape,
      describe,
      replace,
      restyle,
      order,
    ],
  );
}

/** The bytes of each picture, by key, each read once into `cache`; one that is not read is left out, and logged. */
async function readPictures(
  keys: readonly BlobKey[],
  read: ReadPicture | undefined,
  cache: Map<string, Promise<Uint8Array | null>>,
): Promise<Map<string, Uint8Array>> {
  const pictures = new Map<string, Uint8Array>();
  if (!read) return pictures;
  const bytesOf = (key: BlobKey) => {
    let held = cache.get(key);
    if (!held) {
      held = read(key).catch((error: unknown) => {
        debugLog(`[pdf] picture-read-failed key=${key.slice(0, 8)}`, String(error));
        cache.delete(key);
        return null;
      });
      cache.set(key, held);
    }
    return held;
  };
  const bytes = await Promise.all(keys.map(bytesOf));
  for (const [at, each] of bytes.entries()) if (each) pictures.set(keys[at]!, each);
  return pictures;
}
