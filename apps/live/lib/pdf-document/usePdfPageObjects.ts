'use client';

// A page's pictures and shapes with the Object tool in hand (docs/specs/035-pdf-documents/objects.md "Selecting",
// "Placing"): read once the page is drawn, again for another drawer; a press selects the topmost under the pointer, ⌥
// with a press the next one beneath, ⇧ adds it or takes it out; a drag from where no object is draws a rectangle that
// selects every object it touches. A drag of an object, of a handle or of the rotate handle shows its outline as it
// goes and is written once let go, a drag of one of several moving them all; Escape puts it back. A press that never
// moves past PDF_DRAG_SLOP_PX only selects. A move snaps to the smart guides unless ⌘ or Ctrl is held
// (pdf-object-guides.ts). Keys on the selected are pdf-object-keys.ts's. Each change is one step of undo.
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
  type PageMatrix,
  type ObjectBounds,
  type PageObject,
  type PagePoint,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import type { AlignmentGuide } from '@livedoc/document';
import { debugLog } from '@/lib/debug-log';
import { followPointer } from './pdf-follow-pointer';
import {
  GESTURE_CHANGES,
  placeOfDrag,
  reachesOutline,
  touchesRectangle,
  type DragRectangle,
  type ObjectGesture,
} from './pdf-object-gesture';
import { guidedMove } from './pdf-object-guides';
import { objectKeyAct } from './pdf-object-keys';
import { PdfObjectSelection } from './pdf-object-selection';
import type { PdfPageDrawer } from './pdf-page-drawer';
import { objectKey, type PdfObjectEdits, type PdfObjectName } from './usePdfObjectEdits';
import { orderedObjects } from './usePdfObjectOrder';

/** Each object's place while a drag lasts, by its name. */
export type ObjectDrafts = ReadonlyMap<PdfObjectName, ObjectPlace>;

export type PdfPageObjects = {
  /** The page's objects still drawn, in the order its content draws them; none before they are read. */
  readonly objects: readonly PageObject[];
  /** The objects selected on this page, as read, the key one first. */
  readonly picked: readonly PageObject[];
  /** The object selected on this page where it is the only one, as read. */
  readonly selected: PageObject | null;
  /** Whether the object selected on this page is in cropping. */
  readonly cropping: boolean;
  readonly hovered: PdfObjectName | null;
  /** The rectangle a drag from where no object is draws, in view space, while it lasts. */
  readonly rectangle: DragRectangle | null;
  /** The smart guides a move meets, in page space, while it lasts (objects.md "Arranging": Smart guides). */
  readonly guides: readonly AlignmentGuide[];
  /** An object's place now: as a drag has it, or as the edits hold it. */
  readonly placeOf: (object: PageObject) => ObjectPlace | undefined;
  /** A press on the page: the object under it selected and dragged; answers the object to focus, or none. */
  readonly onPress: (event: ReactPointerEvent<HTMLElement>) => PageObject | null;
  readonly onHover: (event: ReactPointerEvent<HTMLElement>) => void;
  /** The pointer left the page: nothing is under it. */
  readonly leave: () => void;
  readonly startDrag: (
    object: PageObject,
    gesture: ObjectGesture,
    event: ReactPointerEvent<HTMLElement | SVGElement>,
  ) => void;
  /** A key on an object: whether it was one of the selected's. */
  readonly onKey: (
    object: PageObject,
    event: { key: string; shiftKey: boolean; altKey: boolean },
  ) => boolean;
  /** An object focused: selected alone, unless it is selected already. */
  readonly focus: (object: PageObject) => void;
};

const NO_GUIDES: readonly AlignmentGuide[] = [];

export function usePdfPageObjects({
  engine,
  edits,
  index,
  matrix,
  drawnBy,
  active,
  reach,
  snap,
  pageBox,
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
  // How near a moved box snaps to a smart guide, in points.
  snap: number;
  // The page's box in page space, as it is drawn.
  pageBox: ObjectBounds;
  // A point of the window in view space.
  viewOf: (event: { clientX: number; clientY: number }) => PagePoint;
}): PdfPageObjects {
  const [read, setRead] = useState<{
    by: PdfPageDrawer;
    objects: readonly PageObject[];
    count: number;
  } | null>(null);
  const [hovered, setHovered] = useState<PdfObjectName | null>(null);
  const [drafts, setDrafts] = useState<ObjectDrafts | null>(null);
  const [rectangle, setRectangle] = useState<DragRectangle | null>(null);
  const [guides, setGuides] = useState<readonly AlignmentGuide[]>(NO_GUIDES);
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
  const picked = useMemo(() => {
    if (chosen?.page !== index) return [];
    const byName = new Map(objects.map((object) => [object.name, object]));
    return PdfObjectSelection.all(chosen).flatMap((each) => byName.get(each.name) ?? []);
  }, [chosen, objects, index]);
  const selected = picked.length === 1 ? picked[0]! : null;
  const cropping = isCropping && selected?.kind === 'picture';

  const placeOf = useCallback(
    (object: PageObject): ObjectPlace | undefined =>
      drafts?.get(object.name) ?? edits.places.get(objectKey(index, object.name)),
    [drafts, edits.places, index],
  );

  /** Each object's outline in view space. */
  const outlineOf = (object: PageObject) =>
    ObjectPlace.corners(placeOf(object), object.bounds).map((corner) =>
      PageView.toView(matrix, corner),
    );

  /** The objects under a point of the view, topmost first. */
  const under = (view: PagePoint): PageObject[] =>
    objects.filter((object) => reachesOutline(outlineOf(object), view, reach)).reverse();

  const select = useCallback(
    (object: PageObject | null) => selection.set(object ? { page: index, object } : null),
    [selection, index],
  );

  const focus = useCallback(
    (object: PageObject) => {
      const now = selection.get();
      const among =
        now?.page === index &&
        PdfObjectSelection.all(now).some((each) => each.name === object.name);
      if (!among) select(object);
    },
    [selection, index, select],
  );

  /**
   * A drag of `object`: of it, or of a handle, followed until let go and written then; `together`, the others moved
   * with it, a move's alone. Escape puts them back.
   */
  const startDrag = (
    object: PageObject,
    gesture: ObjectGesture,
    event: ReactPointerEvent<HTMLElement | SVGElement>,
    together: readonly PageObject[] = [object],
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const start = PageView.toPage(matrix, viewOf(event));
    const moving = gesture.kind === 'move' ? together : [object];
    const before = new Map(
      moving.map((each) => [each, edits.places.get(objectKey(index, each.name))]),
    );
    // A handle drags at once; the object itself only once it moves past the slop.
    let dragging = gesture.kind !== 'move';
    let last: ObjectDrafts | null = null;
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
        const placed = new Map(
          moving.map((each) => [
            each.name,
            placeOfDrag(gesture, before.get(each), each.bounds, start, to, moved.shiftKey),
          ]),
        );
        const guided = gesture.kind === 'move' && !(moved.metaKey || moved.ctrlKey);
        const snapped = guided
          ? guidedMove(
              moving.map((each) => ({ bounds: each.bounds, place: placed.get(each.name) })),
              objects
                .filter((each) => !moving.includes(each))
                .map((each) => ({
                  bounds: each.bounds,
                  place: edits.places.get(objectKey(index, each.name)),
                })),
              pageBox,
              snap,
            )
          : null;
        const { x, y } = snapped?.by ?? { x: 0, y: 0 };
        last =
          x === 0 && y === 0
            ? placed
            : new Map(
                [...placed].map(([name, place]) => [name, ObjectPlace.moved(place, { x, y })]),
              );
        setGuides(snapped?.guides ?? NO_GUIDES);
        setDrafts(last);
      },
      end: (_, cancelled) => {
        const done = last;
        cancel.current = null;
        setDrafts(null);
        setGuides(NO_GUIDES);
        // A press on one of several that never became a drag selects it alone.
        if (!cancelled && !dragging && moving.length > 1) select(object);
        if (cancelled || !dragging || !done) return;
        const placed = moving.flatMap((each) => {
          const place = done.get(each.name);
          return place ? [{ object: each, place }] : [];
        });
        edits.placeEach(index, placed, GESTURE_CHANGES[gesture.kind]);
      },
    });
    cancel.current = () => {
      stopFollowing();
      cancel.current = null;
      setDrafts(null);
      setGuides(NO_GUIDES);
    };
  };

  /** A drag from where no object is: the rectangle it draws selects every object it touches, added to with ⇧. */
  const startRectangle = (event: ReactPointerEvent<HTMLElement>, adding: boolean) => {
    // The press is the layer's alone: the page under it would take the pointer for text.
    event.preventDefault();
    event.stopPropagation();
    const from = viewOf(event);
    const kept = adding ? picked : [];
    let dragging = false;
    let last: DragRectangle | null = null;
    const stopFollowing = followPointer(event.currentTarget, event.pointerId, {
      move: (moved) => {
        if (
          !dragging &&
          Math.hypot(moved.clientX - event.clientX, moved.clientY - event.clientY) <
            PDF_DRAG_SLOP_PX
        )
          return;
        dragging = true;
        last = { from, to: viewOf(moved) };
        setRectangle(last);
      },
      end: (_, cancelled) => {
        const done = last;
        cancel.current = null;
        setRectangle(null);
        if (cancelled || !done) return;
        const touched = objects.filter((object) => touchesRectangle(outlineOf(object), done));
        const names = new Set(kept.map(({ name }) => name));
        selection.set(
          PdfObjectSelection.of(index, [
            ...kept,
            ...touched.filter(({ name }) => !names.has(name)),
          ]),
        );
      },
    });
    cancel.current = () => {
      stopFollowing();
      cancel.current = null;
      setRectangle(null);
    };
  };

  const onPress = (event: ReactPointerEvent<HTMLElement>): PageObject | null => {
    if (event.button !== 0) return null;
    const found = under(viewOf(event));
    // ⌥ cycles to the one beneath the one selected.
    const at =
      event.altKey && selected ? found.findIndex((each) => each.name === selected.name) : -1;
    const object = found[(at + 1) % Math.max(found.length, 1)] ?? null;
    if (!object) {
      if (!event.shiftKey) select(null);
      startRectangle(event, event.shiftKey);
      return null;
    }
    if (event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      const next = PdfObjectSelection.toggled(selection.get(), index, object);
      selection.set(next);
      return next && PdfObjectSelection.all(next).includes(object) ? object : null;
    }
    // A press on one of several moves them all; on any other, it alone.
    const several = picked.length > 1 && picked.some((each) => each.name === object.name);
    if (!several) select(object);
    startDrag(object, { kind: 'move' }, event, several ? picked : [object]);
    return object;
  };

  const onHover = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.buttons !== 0) return;
    setHovered(under(viewOf(event))[0]?.name ?? null);
  };

  // Escape puts what is dragged back, and ends a rectangle, while a drag lasts.
  useEffect(() => {
    if (!drafts && !rectangle) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      cancel.current?.();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [drafts, rectangle]);

  const onKey = (
    object: PageObject,
    event: { key: string; shiftKey: boolean; altKey: boolean },
  ): boolean => {
    // The key acts on every object selected where the one focused is among them.
    const acting = picked.some((each) => each.name === object.name) ? picked : [object];
    const act = objectKeyAct(acting, event, { placeOf, matrix, cropping });
    if (!act) return false;
    if (act.kind === 'remove') edits.removeEach(index, acting);
    if (act.kind === 'place') edits.placeEach(index, act.placed, act.change);
    return true;
  };

  const leave = () => setHovered(null);

  return {
    ...{ objects, picked, selected, cropping, hovered, rectangle, guides, placeOf },
    ...{ onPress, onHover, leave, startDrag, onKey, focus },
  };
}
