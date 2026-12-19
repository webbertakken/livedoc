'use client';

// The organise view's grid (docs/specs/035-pdf-documents/organising-pages.md "The organise view", "Keyboard and
// accessibility"): every page in the live order, row by row, each fitted into a square box of the grid's size and
// captioned as a thumbnail is, a page of another size than the first adding its size. A grid to assistive
// technology, many selectable, one Tab stop. A press selects (⇧ a run, ⌘ one more or one less), a drag from empty
// space a box, ⌘A all; a selected page dragged to a gap moves the selection there (⌥ copies); a double press or Enter
// opens the page; Escape leaves. Arrow keys move, Space selects, ⇧ with an arrow extends; Delete deletes the selection,
// ⌘X and ⌘C hold it and ⌘V puts what is held after the page focused.
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type DragEvent,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import type { PageInfo, PageName } from '@livedoc/pdf-documents';
import { marksOnPage, type PdfMarksStore } from '@/lib/pdf-document/pdf-marks-store';
import type { PdfPageDrawer } from '@/lib/pdf-document/pdf-page-drawer';
import { PageSelection } from '@/lib/pdf-document/pdf-page-selection';
import { usePdfPresencePeers, type PdfPresencePeer } from '@/lib/pdf-document/pdf-presence-store';
import { PdfThumbnailCopy, thumbnailSize } from '@/lib/pdf-document/pdf-thumbnails';
import type { PdfOrganiseView } from '@/lib/pdf-document/usePdfOrganiseView';
import { HELD_MARGIN, NEAR_MARGIN, useWithin } from '@/lib/pdf-document/useWithin';
import { usePdfThumbnailPicture } from '@/lib/pdf-document/usePdfThumbnailPicture';
import type { PdfThumbnailActions } from './PdfThumbnails';
import { PdfThumbnailPicture } from './PdfThumbnailPicture';

const NOBODY: readonly PdfPresencePeer[] = [];
/** What a dragged cell carries: its page's name, never its content. */
const PAGE_DRAG = 'application/x-livedoc-pdf-page';
/** A cell's room around its box, and the gap between cells, in CSS pixels. */
const CELL_PAD_PX = 12;
const GAP_PX = 16;
/** How far a press on empty space moves before it draws a box, in CSS pixels. */
const BOX_START_PX = 4;

type Box = { readonly x: number; readonly y: number; readonly toX: number; readonly toY: number };

/** Whether two pages are one size, either way up: a page turned is not another size. */
const sameSize = (one: PageInfo, other: PageInfo) => {
  const sides = (page: PageInfo) => [page.width, page.height].map(Math.round).sort((x, y) => x - y);
  const [a, b] = [sides(one), sides(other)];
  return a[0] === b[0] && a[1] === b[1];
};

const boxRect = (box: Box) => ({
  left: Math.min(box.x, box.toX),
  top: Math.min(box.y, box.toY),
  width: Math.abs(box.toX - box.x),
  height: Math.abs(box.toY - box.y),
});

export function PdfOrganiseGrid({
  tabId,
  pages,
  drawer,
  drawings,
  marks,
  organise,
  onMove,
  onDuplicate,
  onDelete,
  onHold,
  onPaste,
}: {
  tabId: string;
  pages: readonly PageInfo[];
  drawer: PdfPageDrawer;
  drawings?: ReadonlyMap<number, number>;
  marks: PdfMarksStore;
  organise: PdfOrganiseView;
} & PdfThumbnailActions) {
  const { selection, chosen, boxPx, press, selectAll, selectBox, leave } = organise;
  const order = useMemo(() => pages.map(({ name }) => name), [pages]);
  const scroller = useRef<HTMLDivElement | null>(null);
  const grid = useRef<HTMLDivElement | null>(null);
  const near = useWithin(scroller, NEAR_MARGIN);
  const held = useWithin(scroller, HELD_MARGIN);
  const { watch: watchNear } = near;
  const { watch: watchHeld } = held;
  const register = useCallback(
    (index: number, element: HTMLElement | null) => {
      watchNear(index, element);
      watchHeld(index, element);
    },
    [watchNear, watchHeld],
  );
  const byPage = useSyncExternalStore(marks.subscribe, marks.get, marks.get);
  const peers = usePdfPresencePeers(tabId);
  const here = useMemo(() => {
    const out = new Map<string, PdfPresencePeer[]>();
    for (const peer of peers) {
      const list = out.get(peer.place.page);
      if (list) list.push(peer);
      else out.set(peer.place.page, [peer]);
    }
    return out;
  }, [peers]);

  // As many columns as the grid's width holds.
  const cell = boxPx + CELL_PAD_PX * 2;
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const watch = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  const columns = Math.max(1, Math.floor((width + GAP_PX) / (cell + GAP_PX)));
  const rows = useMemo(() => {
    const out: number[][] = [];
    for (let at = 0; at < pages.length; at += columns)
      out.push(Array.from({ length: Math.min(columns, pages.length - at) }, (_, i) => at + i));
    return out;
  }, [pages.length, columns]);

  // The page focused: the grid's one Tab stop, the first selected as the grid opens.
  const [focused, setFocused] = useState<PageName | null>(() => chosen[0] ?? order[0] ?? null);
  const focusIndex = Math.max(0, focused ? order.indexOf(focused) : 0);
  const focusAt = useCallback(
    (index: number) => {
      const name = order[index];
      if (!name) return;
      setFocused(name);
      grid.current?.querySelector<HTMLElement>(`[data-pdf-organise-page="${index + 1}"]`)?.focus();
    },
    [order],
  );
  // Focus goes into the grid as it opens, and back to the page focused where a new count of columns lays its cells out
  // anew while focus was in it: a blur to nowhere is a cell taken away, never focus leaving.
  const focusIn = useRef(true);
  useLayoutEffect(() => {
    if (focusIn.current)
      grid.current?.querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]')?.focus();
  }, [columns]);
  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    const to = event.relatedTarget as Node | null;
    if (to && !event.currentTarget.contains(to)) focusIn.current = false;
  };
  const onFocus = () => {
    focusIn.current = true;
  };

  // A drag of the selection, and the gap it would land in, shown by a line.
  const [dragging, setDragging] = useState<readonly PageName[] | null>(null);
  const [gap, setGap] = useState<number | null>(null);
  const endDrag = () => {
    setDragging(null);
    setGap(null);
  };
  const startDrag = (name: PageName, event: DragEvent<HTMLElement>) => {
    if (!onMove) return event.preventDefault();
    const moving = PageSelection.has(selection, name) ? chosen : [name];
    if (!PageSelection.has(selection, name)) press(name, {});
    event.dataTransfer.setData(PAGE_DRAG, moving.join(' '));
    event.dataTransfer.effectAllowed = 'copyMove';
    setDragging(moving);
  };
  const dragOver = (event: DragEvent<HTMLElement>, index: number) => {
    if (!onMove || !dragging) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = event.altKey && onDuplicate ? 'copy' : 'move';
    const box = event.currentTarget.getBoundingClientRect();
    setGap(event.clientX < box.left + box.width / 2 ? index : index + 1);
  };
  const drop = (event: DragEvent<HTMLElement>) => {
    if (!onMove || !dragging || gap === null) return;
    event.preventDefault();
    if (event.altKey && onDuplicate) onDuplicate(dragging, gap);
    else onMove(dragging, gap);
    endDrag();
  };

  // A box drawn from empty space selects the pages it touches.
  const [box, setBox] = useState<Box | null>(null);
  const boxFrom = useRef<{ x: number; y: number; adding: boolean } | null>(null);
  const startBox = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as Element).closest('[role="gridcell"]')) return;
    boxFrom.current = {
      x: event.clientX,
      y: event.clientY,
      adding: event.shiftKey || event.metaKey || event.ctrlKey,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const growBox = (event: PointerEvent<HTMLDivElement>) => {
    const from = boxFrom.current;
    if (!from) return;
    const far = Math.hypot(event.clientX - from.x, event.clientY - from.y) >= BOX_START_PX;
    if (far || box) setBox({ x: from.x, y: from.y, toX: event.clientX, toY: event.clientY });
  };
  const endBox = () => {
    const from = boxFrom.current;
    boxFrom.current = null;
    if (!from || !box) return;
    const rect = boxRect(box);
    const touched = [
      ...(grid.current?.querySelectorAll<HTMLElement>('[role="gridcell"]') ?? []),
    ].flatMap((element) => {
      const at = element.getBoundingClientRect();
      const meets =
        at.left < rect.left + rect.width &&
        at.right > rect.left &&
        at.top < rect.top + rect.height &&
        at.bottom > rect.top;
      const name = element.dataset['pdfOrganiseName'] as PageName | undefined;
      return meets && name ? [name] : [];
    });
    selectBox(touched, from.adding);
    setBox(null);
  };

  const pressCell = (name: PageName, event: MouseEvent<HTMLElement>) => {
    setFocused(name);
    press(name, { extend: event.shiftKey, toggle: event.metaKey || event.ctrlKey });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const name = order[focusIndex];
    if (!name) return;
    const command = (event.metaKey || event.ctrlKey) && !event.altKey;
    const key = event.key.toLowerCase();
    const handled = (): void => {
      event.preventDefault();
      event.stopPropagation();
    };
    const acts: Record<string, () => void> = {
      Escape: () => leave(),
      Enter: () => leave(focusIndex),
      ' ': () => press(name, { toggle: true }),
    };
    const act = command && !event.shiftKey && key === 'a' ? selectAll : acts[event.key];
    if (act) {
      handled();
      act();
      return;
    }
    if (onDelete && (event.key === 'Delete' || event.key === 'Backspace')) {
      handled();
      return onDelete(chosen.length > 0 ? chosen : [name]);
    }
    if (
      onHold &&
      onPaste &&
      command &&
      !event.shiftKey &&
      (key === 'x' || key === 'c' || key === 'v')
    ) {
      handled();
      if (key === 'v') return onPaste(name);
      return onHold(key === 'x' ? 'cut' : 'copy', chosen.length > 0 ? chosen : [name]);
    }
    const steps: Record<string, number> = {
      ArrowRight: focusIndex + 1,
      ArrowLeft: focusIndex - 1,
      ArrowDown: focusIndex + columns,
      ArrowUp: focusIndex - columns,
      Home: 0,
      End: order.length - 1,
    };
    const next = steps[event.key];
    if (next === undefined) return;
    handled();
    const to = Math.min(order.length - 1, Math.max(0, next));
    focusAt(to);
    if (event.shiftKey && event.key.startsWith('Arrow')) press(order[to]!, { extend: true });
  };

  const first = pages[0];
  return (
    <div
      ref={scroller}
      onPointerDown={startBox}
      onPointerMove={growBox}
      onPointerUp={endBox}
      onPointerCancel={() => {
        boxFrom.current = null;
        setBox(null);
      }}
      className="relative min-h-0 flex-1 overflow-auto p-4 select-none"
    >
      <div
        ref={grid}
        role="grid"
        aria-label="Pages"
        aria-multiselectable="true"
        aria-rowcount={rows.length}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
        onBlur={onBlur}
        className="grid justify-center"
        style={{ gridTemplateColumns: `repeat(${columns}, ${cell}px)`, gap: GAP_PX }}
      >
        {rows.map((row, at) => (
          <div key={row[0]} role="row" aria-rowindex={at + 1} className="contents">
            {row.map((index) => {
              const info = pages[index]!;
              return (
                <PdfOrganiseCell
                  key={info.name}
                  index={index}
                  page={info}
                  boxPx={boxPx}
                  sized={first !== undefined && !sameSize(info, first)}
                  selected={PageSelection.has(selection, info.name)}
                  focused={index === focusIndex}
                  gapBefore={gap === index}
                  gapAfter={
                    gap === index + 1 &&
                    (index % columns === columns - 1 || index === pages.length - 1)
                  }
                  wanted={near.within.has(index)}
                  held={held.within.has(index)}
                  drawer={drawer}
                  drawing={drawings?.get(index) ?? 0}
                  marks={marksOnPage(byPage, info.name)}
                  people={here.get(info.name) ?? NOBODY}
                  register={register}
                  onPress={pressCell}
                  onOpen={leave}
                  draggable={onMove !== undefined}
                  onDragStart={startDrag}
                  onDragOver={dragOver}
                  onDrop={drop}
                  onDragEnd={endDrag}
                />
              );
            })}
          </div>
        ))}
      </div>
      {box ? (
        <div
          aria-hidden="true"
          data-pdf-organise-box=""
          className="pointer-events-none fixed z-30 border border-(--office-focus) bg-(--office-focus)/15"
          style={boxRect(box)}
        />
      ) : null}
    </div>
  );
}

function PdfOrganiseCell({
  index,
  page,
  boxPx,
  sized,
  selected,
  focused,
  gapBefore,
  gapAfter,
  wanted,
  held,
  drawer,
  drawing,
  marks,
  people,
  register,
  onPress,
  onOpen,
  draggable,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: {
  index: number;
  page: PageInfo;
  boxPx: number;
  /** Its size differs from the first page's: said under its caption. */
  sized: boolean;
  selected: boolean;
  focused: boolean;
  /** The drag's gap is before it, or after it at the end of its row. */
  gapBefore: boolean;
  gapAfter: boolean;
  wanted: boolean;
  held: boolean;
  drawer: PdfPageDrawer;
  drawing: number;
  marks: ReturnType<typeof marksOnPage>;
  people: readonly PdfPresencePeer[];
  register: (index: number, element: HTMLElement | null) => void;
  onPress: (name: PageName, event: MouseEvent<HTMLElement>) => void;
  onOpen: (index: number) => void;
  draggable: boolean;
  onDragStart: (name: PageName, event: DragEvent<HTMLElement>) => void;
  onDragOver: (event: DragEvent<HTMLElement>, index: number) => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
}) {
  const size = thumbnailSize(page, boxPx);
  const picture = usePdfThumbnailPicture({
    index,
    page,
    width: size.width,
    line: 'grid',
    wanted,
    held,
    drawer,
    drawing,
  });
  const named = PdfThumbnailCopy.here(people.map((person) => person.name));
  const describedBy = useId();
  // Kept one function, so the list's watch is handed the cell once, not on every draw.
  const attach = useCallback(
    (element: HTMLElement | null) => register(index, element),
    [register, index],
  );
  return (
    <div
      ref={attach}
      role="gridcell"
      aria-selected={selected}
      aria-label={PdfThumbnailCopy.name(index, page.label)}
      aria-describedby={named ? describedBy : undefined}
      tabIndex={focused ? 0 : -1}
      data-pdf-organise-page={index + 1}
      data-pdf-organise-name={page.name}
      data-pdf-organise-drawn={picture.toView ? 'true' : 'false'}
      onClick={(event) => onPress(page.name, event)}
      onDoubleClick={() => onOpen(index)}
      draggable={draggable || undefined}
      onDragStart={(event) => onDragStart(page.name, event)}
      onDragOver={(event) => onDragOver(event, index)}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={`relative flex cursor-default flex-col items-center gap-1 rounded-control outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) ${
        selected ? 'bg-(--office-pressed)' : 'hover:bg-(--office-hover)'
      }`}
      style={{ padding: CELL_PAD_PX }}
    >
      {gapBefore || gapAfter ? (
        <span
          aria-hidden="true"
          data-pdf-organise-gap=""
          className={`absolute inset-y-2 w-0.5 rounded-full bg-(--office-focus) ${
            gapBefore ? '-left-2.5' : '-right-2.5'
          }`}
        />
      ) : null}
      <span className="flex items-center justify-center" style={{ width: boxPx, height: boxPx }}>
        <PdfThumbnailPicture
          onCanvas={picture.attach}
          toView={picture.toView}
          page={page}
          size={size}
          marks={marks}
          people={people}
          outline={
            selected ? 'outline-2 outline-(--office-focus)' : 'outline-1 outline-(--office-line)'
          }
        />
      </span>
      <span
        className={`text-supporting tabular-nums ${selected ? 'font-medium text-(--office-pressed-ink)' : 'text-(--office-muted)'}`}
      >
        {PdfThumbnailCopy.caption(index, page.label)}
      </span>
      {named ? (
        <span id={describedBy} hidden>
          {named}
        </span>
      ) : null}
      {sized ? (
        <span className="text-glyph text-(--office-muted) tabular-nums">
          {PdfThumbnailCopy.size(page)}
        </span>
      ) : null}
    </div>
  );
}
