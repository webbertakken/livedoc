'use client';

// The Outline panel's Bookmarks tab (docs/specs/035-pdf-documents/reading-surface.md "Outline"): the file's bookmarks as a
// tree, the top level showing and every nested level folded; a press follows the bookmark; the one for the page in
// view is marked, or its nearest shown parent while it is folded. One Tab stop; the tree's keys move and fold. A
// bookmark naming a place deleted goes nowhere (objects.md "Named places"). In Editing (document-tools.md "Changing
// bookmarks"), Add bookmark, and each bookmark's menu (its ⋮, a right-click, Shift+F10): Rename (F2), Set destination
// and Delete (Delete), asked first where bookmarks are under it; Move up, Move down, Indent and Outdent (⌥ with the
// arrows), a drag onto another, and Look… (bold, italic, a colour, shown on the title and a dot). Expand all and Collapse all above the tree, in every mode.
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type * as Y from 'yjs';
import {
  BookmarkMoves,
  NamedPlace,
  type BookmarkId,
  type BookmarkMove,
  type BookmarkPlace,
  type LinkTarget,
  type PageInfo,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { OFFICE_PANEL_START } from '@/components/office/OfficePanel';
import type { Point } from '@/lib/office/context-menu-place';
import { BOOKMARK_MOVES, PDF_BOOKMARK_COPY } from '@/lib/pdf-document/pdf-bookmark-menu';
import { pdfLinkOutcome } from '@/lib/pdf-document/pdf-link';
import { PdfOutline } from '@/lib/pdf-document/pdf-outline';
import {
  usePdfBookmarkEditing,
  type PdfBookmarkSpot,
} from '@/lib/pdf-document/usePdfBookmarkEditing';
import { usePdfBookmarkDrag } from '@/lib/pdf-document/usePdfBookmarkDrag';
import { usePdfOutline } from '@/lib/pdf-document/usePdfOutline';
import type { PdfUndo } from '@/lib/pdf-document/pdf-undo';
import { PdfBookmarkAddressDialog } from './PdfBookmarkAddressDialog';
import { BookmarkDeleteAsk, BookmarkLookDialog, BookmarkRowMenu } from './PdfBookmarkMenus';
import {
  BookmarkDropLine,
  BookmarkFold,
  BookmarkMoreButton,
  BookmarkRenameField,
  BookmarkTreeBar,
} from './PdfBookmarkParts';
import { BookmarkTitle } from './PdfBookmarkTitle';

/** Said while the outline is read, of a file with none, of one cut short, and of one that cannot be read. */
export const OUTLINE_COPY = {
  reading: 'Reading bookmarks…',
  none: 'This PDF has no bookmarks.',
  cut: 'This PDF has more bookmarks than LiveDoc lists (20,000).',
  failed: 'The bookmarks couldn’t be read.',
  nowhere: 'Goes nowhere',
} as const;

/** What changing bookmarks needs, for a session that may change the document in Editing. */
export type PdfBookmarkChanging = {
  readonly undo: Pick<PdfUndo, 'step'> | null;
  readonly spotInView: () => Promise<PdfBookmarkSpot | null>;
  readonly selectedText: () => string;
  /** How many times Insert > Bookmark asked to add: each ask adds one once the outline is read. */
  readonly addAsked: number;
  /** Said politely: a destination set. */
  readonly onSaid: (said: string) => void;
};

export function PdfBookmarksList({
  engine,
  pages,
  page,
  places = [],
  doc = null,
  changing = null,
  onFollow,
}: {
  engine: Pick<PdfEngine, 'outline'>;
  pages: readonly PageInfo[];
  /** The page in view, by its index. */
  page: number;
  /** The named places as listed: a bookmark naming one deleted goes nowhere. */
  places?: readonly NamedPlace[];
  /** The live changes: the bookmarks changed here, by anyone, shown over the file's. */
  doc?: Y.Doc | null;
  /** Changing bookmarks, in Editing for a session that may; null elsewhere. */
  changing?: PdfBookmarkChanging | null;
  /** A bookmark pressed: where it leads, as the file says. */
  onFollow: (target: LinkTarget | null) => void;
}) {
  const read = usePdfOutline(engine, pages, doc);
  // Unfolded and focused bookmarks are held by id, so a bookmark added or deleted keeps the others as they were.
  const [openKeys, setOpenKeys] = useState<ReadonlySet<string>>(new Set());
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<BookmarkId | null>(null);
  // Set web address…: the bookmark whose address is asked for.
  const [addressing, setAddressing] = useState<BookmarkId | null>(null);
  const [menu, setMenu] = useState<{ at: number; point: Point } | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [styling, setStyling] = useState<BookmarkId | null>(null);
  const tree = useRef<HTMLDivElement | null>(null);

  const file = read.phase === 'ready' ? read.file : NO_FILE;
  const editing = usePdfBookmarkEditing({
    doc: changing ? doc : null,
    undo: changing?.undo ?? null,
    home: pages[0]?.name ?? null,
    file,
    offered: changing !== null,
    spotInView: changing?.spotInView ?? NO_SPOT,
    selectedText: changing?.selectedText ?? NO_TEXT,
  });

  const items = useMemo(() => (read.phase === 'ready' ? read.shown : []), [read]);
  const outline = useMemo(
    () => (read.phase === 'ready' ? PdfOutline.of(items) : null),
    [read, items],
  );
  const keyOf = (at: number): string => items[at]?.id ?? `#${at}`;
  const open = useMemo(
    () => new Set(items.flatMap((item, at) => (openKeys.has(item.id ?? `#${at}`) ? [at] : []))),
    [items, openKeys],
  );
  const focused = focusedKey === null ? null : items.findIndex((_, at) => keyOf(at) === focusedKey);

  const names = useMemo(() => pages.map((info) => info.name), [pages]);
  const shown = useMemo(() => (outline ? PdfOutline.shown(outline, open) : []), [outline, open]);
  const marked = outline
    ? PdfOutline.shownOf(outline, open, PdfOutline.current(outline, names, page))
    : null;
  // The one Tab stop: the bookmark last focused while it shows, else the one marked, else the first.
  const stop =
    focused !== null && focused >= 0 && shown.includes(focused)
      ? focused
      : (marked ?? shown[0] ?? null);

  const focusAt = (at: number) =>
    requestAnimationFrame(() =>
      tree.current?.querySelector<HTMLElement>(`[data-pdf-bookmark="${at}"]`)?.focus(),
    );

  // Insert > Bookmark: each ask adds one under the bookmark focused, once the outline is read.
  const asked = useRef(changing?.addAsked ?? 0);
  const add = useCallback(
    async (parentAt: number | null) => {
      if (!editing) return;
      const parent = parentAt === null ? null : (items[parentAt]?.id ?? null);
      const id = await editing.add(parent);
      if (!id) return;
      if (parent) setOpenKeys((before) => new Set([...before, parent]));
      setFocusedKey(id);
      setRenaming(id);
    },
    [editing, items],
  );
  useEffect(() => {
    const now = changing?.addAsked ?? 0;
    if (now === asked.current || read.phase !== 'ready') return;
    asked.current = now;
    void add(stop);
  }, [changing?.addAsked, read.phase, add, stop]);

  // A move: the bookmark goes to its place, its new parent unfolds, and focus follows it there once it shows.
  const movedTo = useRef<BookmarkId | null>(null);
  const moveTo = useCallback(
    (at: number, place: BookmarkPlace) => {
      const id = items[at]?.id;
      if (!editing || !id || !editing.move(id, place)) return;
      const parent = place.parent;
      if (parent) setOpenKeys((before) => new Set([...before, parent]));
      setFocusedKey(id);
      movedTo.current = id;
    },
    [editing, items],
  );
  useEffect(() => {
    const id = movedTo.current;
    if (!id) return;
    const at = items.findIndex((item) => item.id === id);
    const row = tree.current?.querySelector<HTMLElement>(`[data-pdf-bookmark="${at}"]`);
    if (!row) return;
    movedTo.current = null;
    row.focus();
  }, [items, openKeys]);
  const drag = usePdfBookmarkDrag({
    outline: items,
    enabled: editing !== null && renaming === null,
    onDrop: moveTo,
  });
  const moveBy = (at: number, move: BookmarkMove) => {
    const place = BookmarkMoves.placeOf(items, at, move);
    if (place) moveTo(at, place);
  };

  if (read.phase === 'reading')
    return (
      <p role="status" className="px-2 py-2 text-body text-(--office-muted)">
        {OUTLINE_COPY.reading}
      </p>
    );
  if (read.phase === 'failed' || !outline)
    return (
      <p role="alert" className="px-2 py-2 text-body">
        {OUTLINE_COPY.failed}
      </p>
    );

  const adding = editing
    ? { first: outline.nodes.length === 0, onAdd: () => void add(stop) }
    : null;

  if (outline.nodes.length === 0)
    return (
      <>
        <p className="px-2 py-2 text-body text-(--office-muted)">{OUTLINE_COPY.none}</p>
        <BookmarkTreeBar add={adding} fold={null} />
      </>
    );

  // Expand all until every bookmark with bookmarks under it is unfolded, then Collapse all.
  const folding = PdfOutline.allOpen(outline);
  const allOpen = [...folding].every((at) => open.has(at));
  const fold =
    folding.size > 0
      ? {
          allOpen,
          onToggle: () =>
            setOpenKeys(allOpen ? new Set() : new Set([...folding].map((at) => keyOf(at)))),
        }
      : null;

  const toggle = (at: number) =>
    setOpenKeys((before) => {
      const next = new Set(before);
      const key = keyOf(at);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const levelOf = (at: number): number => {
    let level = 1;
    for (let up = outline.nodes[at]!.parent; up !== null; up = outline.nodes[up]!.parent)
      level += 1;
    return level;
  };
  const remove = (at: number) => {
    const item = items[at];
    if (!editing || !item?.id) return;
    if (item.under > 0) setDeleting(at);
    else editing.remove(item.id);
  };
  const setDestination = (at: number) => {
    const id = items[at]?.id;
    if (!editing || !id) return;
    void editing.setDestination(id).then((title) => {
      if (title) changing?.onSaid(PDF_BOOKMARK_COPY.set(title));
    });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (stop === null || renaming !== null) return;
    const id = items[stop]?.id ?? null;
    const moved = BOOKMARK_MOVES.find(({ key }) => key === event.key);
    if (moved && event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
      // ⌥ with an arrow moves the bookmark in Editing, and there never reaches the browser (⌥← is Back).
      if (!editing || !id) return;
      event.preventDefault();
      moveBy(stop, moved.move);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      onFollow(outline.nodes[stop]!.item.target);
      return;
    }
    if (editing && id && event.key === 'F2') {
      event.preventDefault();
      setRenaming(id);
      return;
    }
    if (editing && id && event.key === 'Delete') {
      event.preventDefault();
      remove(stop);
      return;
    }
    if (editing && id && (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey))) {
      event.preventDefault();
      const box = (event.target as HTMLElement).getBoundingClientRect();
      setMenu({ at: stop, point: { x: box.left, y: box.bottom } });
      return;
    }
    const move = PdfOutline.key(outline, open, stop, event.key);
    if (!move) return;
    event.preventDefault();
    if (move.openAll) setOpenKeys(new Set([...PdfOutline.allOpen(outline)].map((at) => keyOf(at))));
    else if (move.open !== undefined || move.close !== undefined) toggle(move.open ?? move.close!);
    setFocusedKey(keyOf(move.focus));
    // Focus follows once the bookmark shows: a child is drawn after its parent unfolds.
    focusAt(move.focus);
  };

  const menuItem = menu ? items[menu.at] : undefined;
  const deletingItem = deleting === null ? undefined : items[deleting];
  const stylingItem = styling === null ? null : (items.find((item) => item.id === styling) ?? null);

  return (
    <>
      <BookmarkTreeBar add={adding} fold={fold} />
      <div ref={tree} role="tree" aria-label="Bookmarks" onKeyDown={onKeyDown} className="py-1">
        {shown.map((at) => {
          const node = outline.nodes[at]!;
          const item = items[at]!;
          const parent =
            node.parent === null ? PdfOutline.roots(outline) : outline.nodes[node.parent]!.children;
          const folds = node.children.length > 0;
          const goes = pdfLinkOutcome(NamedPlace.resolve(node.item.target, places), names).kind;
          const nowhere = goes === 'nowhere' || goes === 'place-deleted';
          const level = levelOf(at);
          const changeable = editing !== null && item.id !== null;
          const isRenaming = changeable && renaming === item.id;
          return (
            <div
              key={keyOf(at)}
              role="treeitem"
              aria-level={level}
              aria-setsize={parent.length}
              aria-posinset={parent.indexOf(at) + 1}
              aria-expanded={folds ? open.has(at) : undefined}
              aria-selected={false}
              aria-current={at === marked ? 'location' : undefined}
              tabIndex={at === stop && !isRenaming ? 0 : -1}
              {...(at === stop ? { [OFFICE_PANEL_START]: '' } : {})}
              data-pdf-bookmark={at}
              {...drag.rowProps(at)}
              onFocus={() => setFocusedKey(keyOf(at))}
              onClick={isRenaming ? undefined : () => onFollow(node.item.target)}
              onContextMenu={(event) => {
                if (!changeable) return;
                event.preventDefault();
                setMenu({ at, point: { x: event.clientX, y: event.clientY } });
              }}
              style={{ paddingLeft: 4 + (level - 1) * 16 }}
              className={`group relative flex min-h-row cursor-pointer items-center pointer-coarse:min-h-11 gap-1 rounded-control pr-2 text-body outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) ${
                at === marked ? 'bg-(--office-pressed) font-medium text-(--office-pressed-ink)' : ''
              } ${drag.over?.at === at && drag.over.side === 'inside' ? 'ring-2 ring-(--office-focus)' : ''}`}
            >
              {drag.over?.at === at ? <BookmarkDropLine side={drag.over.side} /> : null}
              <BookmarkFold at={at} folds={folds} open={open.has(at)} onToggle={() => toggle(at)} />
              {isRenaming && editing && item.id ? (
                <BookmarkRenameField
                  title={item.title}
                  onDone={(typed) => {
                    if (typed !== null) editing.rename(item.id!, typed);
                    setRenaming(null);
                    focusAt(at);
                  }}
                />
              ) : (
                <BookmarkTitle title={item.title} look={item.look} />
              )}
              {nowhere && !isRenaming ? (
                <span className="shrink-0 text-supporting text-(--office-muted)">
                  {OUTLINE_COPY.nowhere}
                </span>
              ) : null}
              {changeable && !isRenaming ? (
                <BookmarkMoreButton
                  label={`${PDF_BOOKMARK_COPY.more} ${item.title}`}
                  onMenu={(point) => setMenu({ at, point })}
                />
              ) : null}
            </div>
          );
        })}
      </div>
      {read.cut ? (
        <p className="px-2 py-2 text-supporting text-(--office-muted)">{OUTLINE_COPY.cut}</p>
      ) : null}
      {menu && menuItem?.id && editing ? (
        <BookmarkRowMenu
          outline={items}
          at={menu.at}
          point={menu.point}
          onRename={() => setRenaming(menuItem.id)}
          onSetDestination={() => setDestination(menu.at)}
          onSetAddress={() => setAddressing(menuItem.id)}
          onDelete={() => remove(menu.at)}
          onLook={() => setStyling(menuItem.id)}
          onMove={(move) => moveBy(menu.at, move)}
          onClose={() => setMenu(null)}
        />
      ) : null}
      <PdfBookmarkAddressDialog
        bookmark={items.find((item) => item.id !== null && item.id === addressing) ?? null}
        onClose={() => setAddressing(null)}
        onApply={(typed) => {
          if (!editing || !addressing) return null;
          const set = editing.setAddress(addressing, typed);
          if ('problem' in set) return set.problem;
          changing?.onSaid(PDF_BOOKMARK_COPY.addressSet(set.address));
          setAddressing(null);
          return null;
        }}
      />
      <BookmarkLookDialog
        bookmark={stylingItem}
        onClose={() => setStyling(null)}
        onApply={(look) => {
          if (editing && styling) editing.setLook(styling, look);
          setStyling(null);
        }}
      />
      <BookmarkDeleteAsk
        bookmark={deletingItem?.id ? deletingItem : null}
        onClose={() => setDeleting(null)}
        onDelete={() => {
          if (editing && deletingItem?.id) editing.remove(deletingItem.id);
          setDeleting(null);
        }}
      />
    </>
  );
}

const NO_FILE: readonly never[] = [];
const NO_SPOT = async (): Promise<null> => null;
const NO_TEXT = (): string => '';
