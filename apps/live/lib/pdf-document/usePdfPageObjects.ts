'use client';

// A page's pictures and shapes with the Object tool in hand (docs/specs/035-pdf-documents/objects.md "Selecting",
// "Placing"): read once the page is drawn, again for another drawer; a press selects the topmost under the pointer, ⌥
// with a press the next one beneath; a drag of an object, of a handle or of the rotate handle shows its outline as it
// goes and is written once let go; Escape puts it back. A press that never moves past PDF_DRAG_SLOP_PX only selects.
// Keys on the selected object move, resize and delete it; in cropping, an arrow cuts the side it points to, ⌥ gives it
// back (objects.md "Pictures": Crop). Each change is one step of undo.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ObjectOrder,
  ObjectPlace,
  PageView,
  PDF_DRAG_SLOP_PX,
  PDF_MARK_NUDGE_FAR_PT,
  PDF_MARK_NUDGE_PT,
  type PageMatrix,
  type PageObject,
  type PagePoint,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { followPointer } from './pdf-follow-pointer';
import {
  GESTURE_CHANGES,
  objectHandlePlaces,
  placeOfDrag,
  reachesOutline,
  sideToward,
  type ObjectGesture,
} from './pdf-object-gesture';
import type { PdfPageDrawer } from './pdf-page-drawer';
import { objectKey, type PdfObjectEdits, type PdfObjectName } from './usePdfObjectEdits';
import { orderedObjects } from './usePdfObjectOrder';

/** Each arrow's way on screen, in view units. */
const ARROWS: Readonly<Record<string, PagePoint>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/** An object's place while a drag lasts. */
export type ObjectDraft = { readonly name: PdfObjectName; readonly place: ObjectPlace };

export type PdfPageObjects = {
  /** The page's objects still drawn, in the order its content draws them; none before they are read. */
  readonly objects: readonly PageObject[];
  /** The object selected on this page, as read. */
  readonly selected: PageObject | null;
  /** Whether the object selected on this page is in cropping. */
  readonly cropping: boolean;
  readonly hovered: PdfObjectName | null;
  readonly draft: ObjectDraft | null;
  /** An object's place now: as a drag has it, or as the edits hold it. */
  readonly placeOf: (object: PageObject) => ObjectPlace | undefined;
  /** A press on the page: the object under it selected and dragged; answers the object, or none. */
  readonly onPress: (event: ReactPointerEvent<HTMLElement>) => PageObject | null;
  readonly onHover: (event: ReactPointerEvent<HTMLElement>) => void;
  /** The pointer left the page: nothing is under it. */
  readonly leave: () => void;
  readonly startDrag: (
    object: PageObject,
    gesture: ObjectGesture,
    event: ReactPointerEvent<HTMLElement | SVGElement>,
  ) => void;
  /** A key on an object: whether it was one of the object's. */
  readonly onKey: (
    object: PageObject,
    event: { key: string; shiftKey: boolean; altKey: boolean },
  ) => boolean;
  readonly select: (object: PageObject | null) => void;
};

export function usePdfPageObjects({
  engine,
  edits,
  index,
  matrix,
  drawnBy,
  active,
  reach,
  viewOf,
}: {
  engine: Pick<PdfEngine, 'pageObjects'>;
  edits: PdfObjectEdits;
  index: number;
  // Page space to view space, as the page is drawn.
  matrix: PageMatrix;
  // The drawer the page's picture was drawn by; none until it is drawn.
  drawnBy: PdfPageDrawer | null;
  // Whether the Object tool is in hand in Editing.
  active: boolean;
  // How far from an object's outline a press still reaches it, in view units.
  reach: number;
  // A point of the window in view space.
  viewOf: (event: { clientX: number; clientY: number }) => PagePoint;
}): PdfPageObjects {
  const [read, setRead] = useState<{
    by: PdfPageDrawer;
    objects: readonly PageObject[];
    count: number;
  } | null>(null);
  const [hovered, setHovered] = useState<PdfObjectName | null>(null);
  const [draft, setDraft] = useState<ObjectDraft | null>(null);
  const cancel = useRef<(() => void) | null>(null);
  const { selection } = edits;
  const chosen = useSyncExternalStore(selection.subscribe, selection.get, () => null);
  const isCropping = useSyncExternalStore(
    edits.cropping.subscribe,
    edits.cropping.inHand,
    () => false,
  );

  useEffect(() => {
    if (!active || !drawnBy || read?.by === drawnBy) return undefined;
    let gone = false;
    engine
      .pageObjects(index)
      .then((answer) => {
        if (gone) return;
        setRead({ by: drawnBy, objects: answer?.objects ?? [], count: answer?.count ?? 0 });
        debugLog(
          `[pdf] objects page=${index + 1} count=${answer?.objects.length ?? 0} cut=${answer?.cut ?? false}`,
        );
      })
      .catch((error: unknown) => debugLog(`[pdf] objects-failed page=${index + 1}`, error));
    return () => {
      gone = true;
    };
  }, [active, drawnBy, read, engine, index]);

  // The file's own still drawn and the pictures and shapes added, each with its description as edited, in the order
  // their ranks draw them (objects.md "Arranging": A rank).
  const { removed, added, orders, alts } = edits;
  const objects = useMemo(() => {
    const own = read && read.by === drawnBy ? read : { objects: [], count: 0 };
    const listed = [
      ...own.objects.filter((object) => !removed.has(objectKey(index, object.name))),
      ...(added.get(index) ?? []),
    ].map((object) => {
      const alt = alts.get(objectKey(index, object.name));
      return alt ? { ...object, alt } : object;
    });
    const ranked = orderedObjects(
      { removed, added, orders },
      { page: index, names: own.objects.map(({ name }) => name), count: own.count },
    );
    const at = new Map(ObjectOrder.sorted(ranked).map(({ name }, rank) => [name, rank]));
    return listed.sort((a, b) => (at.get(a.name) ?? 0) - (at.get(b.name) ?? 0));
  }, [read, drawnBy, removed, added, orders, alts, index]);
  const selected =
    chosen?.page === index
      ? (objects.find((each) => each.name === chosen.object.name) ?? null)
      : null;
  const cropping = isCropping && selected?.kind === 'picture';

  const placeOf = useCallback(
    (object: PageObject): ObjectPlace | undefined =>
      draft?.name === object.name ? draft.place : edits.places.get(objectKey(index, object.name)),
    [draft, edits.places, index],
  );

  /** The objects under a point of the view, topmost first. */
  const under = (view: PagePoint): PageObject[] =>
    objects
      .filter((object) =>
        reachesOutline(
          ObjectPlace.corners(placeOf(object), object.bounds).map((corner) =>
            PageView.toView(matrix, corner),
          ),
          view,
          reach,
        ),
      )
      .reverse();

  const select = useCallback(
    (object: PageObject | null) => selection.set(object ? { page: index, object } : null),
    [selection, index],
  );

  const startDrag = (
    object: PageObject,
    gesture: ObjectGesture,
    event: ReactPointerEvent<HTMLElement | SVGElement>,
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const start = PageView.toPage(matrix, viewOf(event));
    const before = edits.places.get(objectKey(index, object.name));
    // A handle drags at once; the object itself only once it moves past the slop.
    let dragging = gesture.kind !== 'move';
    let last: ObjectPlace | null = null;
    const stopFollowing = followPointer(event.currentTarget, event.pointerId, {
      move: (moved) => {
        if (
          !dragging &&
          Math.hypot(moved.clientX - event.clientX, moved.clientY - event.clientY) <
            PDF_DRAG_SLOP_PX
        )
          return;
        dragging = true;
        const to = PageView.toPage(matrix, viewOf(moved));
        if (!start || !to) return;
        last = placeOfDrag(gesture, before, object.bounds, start, to, moved.shiftKey);
        setDraft({ name: object.name, place: last });
      },
      end: (_, cancelled) => {
        const done = last;
        cancel.current = null;
        setDraft(null);
        if (!cancelled && dragging && done)
          edits.place(index, object, done, GESTURE_CHANGES[gesture.kind]);
      },
    });
    // Escape puts the object back: the drag is no longer followed.
    cancel.current = () => {
      stopFollowing();
      cancel.current = null;
      setDraft(null);
    };
  };

  const onPress = (event: ReactPointerEvent<HTMLElement>): PageObject | null => {
    if (event.button !== 0) return null;
    const found = under(viewOf(event));
    // ⌥ cycles to the one beneath the one selected.
    const at =
      event.altKey && selected ? found.findIndex((each) => each.name === selected.name) : -1;
    const object = found[(at + 1) % Math.max(found.length, 1)] ?? null;
    select(object);
    if (object) startDrag(object, { kind: 'move' }, event);
    return object;
  };

  const onHover = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.buttons !== 0) return;
    setHovered(under(viewOf(event))[0]?.name ?? null);
  };

  // Escape puts the object back while a drag lasts.
  useEffect(() => {
    if (!draft) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      cancel.current?.();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [draft]);

  const onKey = (
    object: PageObject,
    event: { key: string; shiftKey: boolean; altKey: boolean },
  ): boolean => {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      edits.remove(index, object);
      return true;
    }
    const arrow = ARROWS[event.key];
    if (!arrow) return false;
    const step = event.shiftKey ? PDF_MARK_NUDGE_FAR_PT : PDF_MARK_NUDGE_PT;
    const place = edits.places.get(objectKey(index, object.name));
    if (cropping && object.name === selected?.name) {
      // The side the arrow points to on screen moves toward the middle, or away with ⌥.
      const side = sideToward(objectHandlePlaces(place, object.bounds, matrix, 0).handles, arrow);
      const from = side && PageView.toPage(matrix, side.at);
      const middle = ObjectPlace.pivot(place, object.bounds);
      const length = from ? Math.hypot(middle.x - from.x, middle.y - from.y) : 0;
      if (!side || !from || length === 0) return true;
      const way = (event.altKey ? -step : step) / length;
      const by = { x: (middle.x - from.x) * way, y: (middle.y - from.y) * way };
      edits.place(
        index,
        object,
        ObjectPlace.cropped(place, object.bounds, side.handle, by),
        'cropped',
      );
      return true;
    }
    if (event.altKey) {
      // The right side and the top move: → and ↑ grow it, ← and ↓ shrink it.
      const handle = arrow.x === 0 ? ({ x: 0, y: 1 } as const) : ({ x: 1, y: 0 } as const);
      const grow = arrow.x === 0 ? -arrow.y : arrow.x;
      const by = turnedBy(
        handle.x === 0 ? { x: 0, y: grow * step } : { x: grow * step, y: 0 },
        place?.turn ?? 0,
      );
      edits.place(
        index,
        object,
        ObjectPlace.sized(place, object.bounds, handle, by, true),
        'resized',
      );
      return true;
    }
    // The way the arrow points on screen, carried onto the page.
    const origin = PageView.toPage(matrix, { x: 0, y: 0 });
    const to = PageView.toPage(matrix, { x: arrow.x * step, y: arrow.y * step });
    if (!origin || !to) return false;
    edits.place(
      index,
      object,
      ObjectPlace.moved(place, { x: to.x - origin.x, y: to.y - origin.y }),
      'moved',
    );
    return true;
  };

  const leave = () => setHovered(null);

  return {
    ...{ objects, selected, cropping, hovered, draft, placeOf },
    ...{ onPress, onHover, leave, startDrag, onKey, select },
  };
}

/** A drag along the object's own sides, turned onto the page as the object stands. */
function turnedBy(by: PagePoint, degrees: number): PagePoint {
  const angle = (degrees * Math.PI) / 180;
  return {
    x: Math.cos(angle) * by.x - Math.sin(angle) * by.y,
    y: Math.sin(angle) * by.x + Math.cos(angle) * by.y,
  };
}
