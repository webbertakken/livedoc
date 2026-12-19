'use client';

// The Outline panel's Bookmarks tab (docs/specs/035-pdf-documents/reading-surface.md "Outline"): the file's bookmarks as a
// tree, the top level showing and every nested level folded; a press follows the bookmark; the one for the page in
// view is marked, or its nearest shown parent while it is folded. One Tab stop; the tree's keys move and fold. A
// bookmark naming a place deleted goes nowhere (objects.md "Named places"). In Editing (document-tools.md "Changing
// bookmarks"), Add bookmark, and each bookmark's menu (its ⋮, a right-click, Shift+F10): Rename (F2), Set destination
// and Delete (Delete), asked first where bookmarks are under it.
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type * as Y from 'yjs';
import { lucideChevronRight, lucidePlus } from '@livedoc/icons/lucide';
import { Glyph, Prims } from '@livedoc/ui';
import {
  Bookmarks,
  NamedPlace,
  type BookmarkId,
  type LinkTarget,
  type PageInfo,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { OfficeContextMenu } from '@/components/office/OfficeContextMenu';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { OFFICE_PANEL_START } from '@/components/office/OfficePanel';
import type { Point } from '@/lib/office/context-menu-place';
import {
  BOOKMARK_DELETE,
  BOOKMARK_RENAME,
  BOOKMARK_SET_DESTINATION,
  PDF_BOOKMARK_COPY,
  pdfBookmarkMenu,
} from '@/lib/pdf-document/pdf-bookmark-menu';
import { pdfLinkOutcome } from '@/lib/pdf-document/pdf-link';
import { PdfOutline } from '@/lib/pdf-document/pdf-outline';
import {
  usePdfBookmarkEditing,
  type PdfBookmarkSpot,
} from '@/lib/pdf-document/usePdfBookmarkEditing';
import { usePdfOutline } from '@/lib/pdf-document/usePdfOutline';
import type { PdfUndo } from '@/lib/pdf-document/pdf-undo';
import { BookmarkMoreButton, BookmarkRenameField } from './PdfBookmarkParts';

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

const ADD_BUTTON =
  'touch-target relative flex h-row items-center gap-1 rounded-full border border-(--office-line) px-3 text-body text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';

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
  const [menu, setMenu] = useState<{ at: number; point: Point } | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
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

  const addButton = editing ? (
    <div className="px-2 py-2">
      <button
        type="button"
        onClick={() => void add(stop)}
        className={ADD_BUTTON}
        data-pdf-bookmark-add=""
      >
        <Glyph size={16} units={24}>
          <Prims prims={lucidePlus} />
        </Glyph>
        {outline.nodes.length === 0 ? PDF_BOOKMARK_COPY.addFirst : PDF_BOOKMARK_COPY.add}
      </button>
    </div>
  ) : null;

  if (outline.nodes.length === 0)
    return (
      <>
        <p className="px-2 py-2 text-body text-(--office-muted)">{OUTLINE_COPY.none}</p>
        {addButton}
      </>
    );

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

  return (
    <>
      {addButton}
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
              onFocus={() => setFocusedKey(keyOf(at))}
              onClick={isRenaming ? undefined : () => onFollow(node.item.target)}
              onContextMenu={(event) => {
                if (!changeable) return;
                event.preventDefault();
                setMenu({ at, point: { x: event.clientX, y: event.clientY } });
              }}
              style={{ paddingLeft: 4 + (level - 1) * 16 }}
              className={`group flex min-h-row cursor-pointer items-center pointer-coarse:min-h-11 gap-1 rounded-control pr-2 text-body outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) ${
                at === marked ? 'bg-(--office-pressed) font-medium text-(--office-pressed-ink)' : ''
              }`}
            >
              <span
                aria-hidden="true"
                data-pdf-bookmark-fold={folds ? at : undefined}
                onClick={(event) => {
                  if (!folds) return;
                  event.stopPropagation();
                  toggle(at);
                }}
                className={`flex size-chip shrink-0 items-center justify-center rounded-control text-(--office-icon) ${
                  folds ? 'hover:bg-(--office-hover)' : 'invisible'
                }`}
              >
                <Glyph size={16} units={24}>
                  <g transform={open.has(at) ? 'rotate(90 12 12)' : undefined}>
                    <Prims prims={lucideChevronRight} />
                  </g>
                </Glyph>
              </span>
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
                <span className="min-w-0 flex-1 truncate">{node.item.title}</span>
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
        <OfficeContextMenu
          entries={pdfBookmarkMenu(Bookmarks.takesDestination(menuItem.target))}
          at={menu.point}
          actions={{
            [BOOKMARK_RENAME]: { run: () => setRenaming(menuItem.id) },
            [BOOKMARK_SET_DESTINATION]: { run: () => setDestination(menu.at) },
            [BOOKMARK_DELETE]: { run: () => remove(menu.at) },
          }}
          shortcutOf={() => null}
          onClose={() => setMenu(null)}
        />
      ) : null}
      <OfficeDialog
        open={deletingItem?.id !== undefined && deletingItem.id !== null}
        onClose={() => setDeleting(null)}
        title={PDF_BOOKMARK_COPY.deleteTitle}
        primary={{
          label: PDF_BOOKMARK_COPY.delete,
          onPress: () => {
            if (editing && deletingItem?.id) editing.remove(deletingItem.id);
            setDeleting(null);
          },
        }}
      >
        <p className="text-body">
          {deletingItem ? PDF_BOOKMARK_COPY.deleteAsk(deletingItem.title, deletingItem.under) : ''}
        </p>
      </OfficeDialog>
    </>
  );
}

const NO_FILE: readonly never[] = [];
const NO_SPOT = async (): Promise<null> => null;
const NO_TEXT = (): string => '';
