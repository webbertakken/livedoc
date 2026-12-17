'use client';

// The pictures and shapes placed and deleted (docs/specs/035-pdf-documents/objects.md "Placing", "Together"): every
// object's edit the live changes hold, whoever made it, told to the engine, which draws each where its place puts it;
// each page whose edits changed has its drawing count moved on, so it, its tiles and its thumbnail are drawn again. A
// place or a deletion is one live change and one step of this person's undo, counted and logged. The Object tool and
// the object selected live here too, so the toolbar, Format and the pages agree. What was changed belongs to its
// engine: another file, another engine, nothing placed.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type * as Y from 'yjs';
import {
  ObjectKey,
  ObjectName,
  ObjectPlace,
  PdfChange,
  PdfLiveChanges,
  type ObjectEdit,
  type PageInfo,
  type PageObject,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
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

/** An object's key among the edits: its page's index and its own. */
export const objectKey = (page: number, object: number): string => `${page}:${object}`;

// Each written out, so the telemetry dashboard's scan reads every event this can send.
const COUNT: Readonly<Record<ObjectPlaceChange, () => void>> = {
  moved: () => track('Pdf', 'Changed', 'Object.Moved'),
  resized: () => track('Pdf', 'Changed', 'Object.Resized'),
  rotated: () => track('Pdf', 'Changed', 'Object.Rotated'),
  flipped: () => track('Pdf', 'Changed', 'Object.Flipped'),
};
const DELETED: Readonly<Record<PageObject['kind'], () => void>> = {
  picture: () => track('Pdf', 'Deleted', 'Picture'),
  shape: () => track('Pdf', 'Deleted', 'Shape'),
};

export type PdfObjectEdits = {
  /** How many times each page, by index, was drawn again for its objects' edits. */
  readonly drawings: ReadonlyMap<number, number>;
  /** Each object's place, by `objectKey`: none for one as the file has it. */
  readonly places: ReadonlyMap<string, ObjectPlace>;
  /** The objects deleted, by `objectKey`. */
  readonly removed: ReadonlySet<string>;
  /** Whether the Object tool is in hand. */
  readonly tool: PdfTextBoxTool;
  /** The object selected with it. */
  readonly selection: PdfObjectSelection;
  /** An object given `place`: whether anything changed. */
  readonly place: (
    page: number,
    object: PageObject,
    place: ObjectPlace,
    change: ObjectPlaceChange,
  ) => boolean;
  /** An object deleted. */
  readonly remove: (page: number, object: PageObject) => void;
};

type Shown = Pick<PdfObjectEdits, 'drawings' | 'places' | 'removed'> & {
  readonly engine: Engine | null;
};

const shownFor = (engine: Engine | null): Shown => ({
  engine,
  drawings: new Map(),
  places: new Map(),
  removed: new Set(),
});

/**
 * The edits of the file `live` holds open. `writable`: whether this session may change page content (`pdfEdits`, as
 * the file's own permissions limit it); without it, nothing is written.
 */
export function usePdfObjectEdits(live: PdfObjectLive | null, writable: boolean): PdfObjectEdits {
  const engine = live?.engine ?? null;
  const [shown, setShown] = useState<Shown>(() => shownFor(engine));
  const [tool] = useState(PdfTextBoxTool.create);
  const [selection] = useState(PdfObjectSelection.create);
  // What each page's edits were when the engine was last told, to draw again only the pages that changed.
  const toldPages = useRef(new Map<number, string>());
  const told = useRef(0);

  const tell = useCallback(() => {
    if (!live) return;
    const indexOf = new Map(live.pages.map(({ name }, index) => [name, index]));
    const edits: ObjectEdit[] = PdfLiveChanges.objectEdits(live.binding.doc).flatMap(
      ({ page, object, place }) => {
        const index = indexOf.get(page);
        return index === undefined
          ? []
          : [{ page: index, object: ObjectName.index(object), place }];
      },
    );
    const byPage = new Map<number, ObjectEdit[]>();
    for (const edit of edits) {
      const list = byPage.get(edit.page);
      if (list) list.push(edit);
      else byPage.set(edit.page, [edit]);
    }
    const pages = new Map([...byPage].map(([page, each]) => [page, JSON.stringify(each)]));
    const changed = [...new Set([...toldPages.current.keys(), ...pages.keys()])].filter(
      (page) => toldPages.current.get(page) !== pages.get(page),
    );
    if (changed.length === 0) return;
    toldPages.current = pages;
    const places = new Map<string, ObjectPlace>();
    const removed = new Set<string>();
    for (const { page, object, place } of edits)
      if (place) places.set(objectKey(page, object), place);
      else removed.add(objectKey(page, object));
    const own = (before: Shown) => (before.engine === live.engine ? before : shownFor(live.engine));
    setShown((before) => ({ ...own(before), places, removed }));
    const now = (told.current += 1);
    live.engine
      .showObjectEdits(edits)
      .then(() => {
        if (now !== told.current) return;
        setShown((before) => {
          const drawings = new Map(own(before).drawings);
          for (const page of changed) drawings.set(page, (drawings.get(page) ?? 0) + 1);
          return { ...own(before), drawings };
        });
      })
      .catch((error: unknown) => {
        debugLog(`[pdf] object-edit-failed page=${(changed[0] ?? 0) + 1} reason=engine`, error);
      });
  }, [live]);

  // Every edit the live changes hold, drawn as it lands, whoever made it.
  useEffect(() => {
    if (!live) return undefined;
    const roots = [live.binding.doc.getMap('objects'), live.binding.doc.getMap('removed')];
    tell();
    for (const root of roots) root.observeDeep(tell);
    return () => {
      for (const root of roots) root.unobserveDeep(tell);
      toldPages.current = new Map();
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
      const name = ObjectName.of(object.index);
      const written = write(page, (pageName) => {
        // The place the live changes hold now; an entry that is no place is put over whole.
        const held = doc?.getMap<Y.Map<unknown>>('objects').get(ObjectKey.of(pageName, name));
        const before = held ? ObjectPlace.parse(held.toJSON()) : null;
        return PdfChange.placeObject(pageName, name, before, next);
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
      if (!write(page, (name) => PdfChange.removeObject(name, ObjectName.of(object.index)))) return;
      DELETED[object.kind]();
      debugLog(`[pdf] object-place page=${page + 1} kind=${object.kind} change=deleted`);
      if (selection.get()?.object.index === object.index) selection.set(null);
    },
    [write, selection],
  );

  const nothing = useMemo(() => shownFor(engine), [engine]);
  const current = shown.engine === engine ? shown : nothing;
  return useMemo(
    () => ({
      drawings: current.drawings,
      places: current.places,
      removed: current.removed,
      tool,
      selection,
      place,
      remove,
    }),
    [current.drawings, current.places, current.removed, tool, selection, place, remove],
  );
}
