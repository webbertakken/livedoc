// Bookmarks changed here (docs/specs/035-pdf-documents/document-tools.md "Changing bookmarks"): each a `document`
// entry over the file's outline, a bookmark of the stored file named by its object number and one added by a fresh
// id; the outline shown is the file's with every entry over it, each parent's bookmarks in rank order. Pure: the
// surface shows what this answers, and the bake writes it.
import { compareRank, rankBetween } from '@livedoc/items';
import type { OutlineItem } from './engine-contract';
import { LinkTarget } from './link-target';
import { PDF_MAX_COORDINATE, PDF_MAX_TREE_DEPTH, PDF_NAME_MAX_CHARS } from './limits';
import { PageName } from './page-name';
import { PageOrder } from './page-order';

/** A bookmark of the stored file by its object number, or one added here. */
export type BookmarkId = `o:${number}` | `n:${string}`;

/** A bookmark's destination on a page: the page by its name, the height on it in page points, and a zoom. */
export type BookmarkDestination = {
  readonly page: PageName;
  readonly top: number | null;
  readonly zoom: number | null;
};

/** Where a bookmark set here leads: a place on a page, or an address a reader may open, as a link's. */
export type BookmarkTo = BookmarkDestination | { readonly address: string };

/** A bookmark's look: bold, italic, and its own colour (`#rrggbb`), or none (Automatic). */
export type BookmarkLook = {
  readonly bold: boolean;
  readonly italic: boolean;
  readonly colour: string | null;
};

/** What a bookmark's entry holds: of one of the file, only what changed; of one added, all but `deleted`. */
export type BookmarkEntry = {
  readonly title?: string;
  /** Its parent's id, or null at the top level; absent where it stays where the file has it. */
  readonly parent?: BookmarkId | null;
  readonly rank?: string;
  readonly to?: BookmarkTo;
  readonly bold?: boolean;
  readonly italic?: boolean;
  /** Its colour, `#rrggbb`; null for Automatic. */
  readonly colour?: string | null;
  readonly deleted?: true;
};

/** A bookmark of the outline as the engine reads it: with its id where it is the stored file's own. */
export type FileBookmark = OutlineItem;

/** A bookmark shown: its id where it may be changed here, its title, depth and where it leads. */
export type ShownBookmark = {
  readonly id: BookmarkId | null;
  readonly title: string;
  readonly depth: number;
  readonly target: LinkTarget | null;
  /** Its parent's id; null at the top level, or under a bookmark that is not changed here. */
  readonly parent: BookmarkId | null;
  /** How many bookmarks are under it, at any depth. */
  readonly under: number;
  readonly look: BookmarkLook;
  /** Its rank among its parent's bookmarks: its own place in the file's, or the one an entry set. */
  readonly rank: string;
};

/** The `document` root's entries for bookmarks. */
const PREFIX = 'bookmark:';
const OWN = /^o:[1-9]\d{0,9}$/;
const FRESH = /^n:[A-Za-z0-9_-]{1,64}$/;
const COLOUR = /^#[0-9a-f]{6}$/;
/** A bookmark with no look of its own: plain, in the reader's ink. */
export const PLAIN_BOOKMARK: BookmarkLook = { bold: false, italic: false, colour: null };
/** The least and most zoom a bookmark set here leads at: a tenth, and sixty-four times. */
export const PDF_BOOKMARK_ZOOM_RANGE = [0.1, 64] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFinite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

type Node = {
  id: BookmarkId | null;
  title: string;
  target: LinkTarget | null;
  parent: Node | null;
  rank: string;
  look: BookmarkLook;
  deleted: boolean;
  children: Node[];
};

export const Bookmarks = {
  /** The entry key of a bookmark. */
  keyOf: (id: BookmarkId): string => `${PREFIX}${id}`,
  /** The bookmark an entry key names; null where it names none. */
  idOfKey: (key: string): BookmarkId | null =>
    key.startsWith(PREFIX) ? Bookmarks.parseId(key.slice(PREFIX.length)) : null,
  parseId: (value: unknown): BookmarkId | null =>
    typeof value === 'string' && (OWN.test(value) || FRESH.test(value))
      ? (value as BookmarkId)
      : null,
  /** The id of the stored file's bookmark of that object number. */
  ofObject: (object: number): BookmarkId => `o:${object}`,
  /** A fresh id for a bookmark added now. */
  fresh: (): BookmarkId => `n:${crypto.randomUUID()}`,
  isAdded: (id: BookmarkId): boolean => id.startsWith('n:'),
  /** A title as it may be set: 1 to `PDF_NAME_MAX_CHARS` characters, not all spaces. */
  isTitle: (value: unknown): value is string =>
    typeof value === 'string' && value.length <= PDF_NAME_MAX_CHARS && value.trim() !== '',
  /** Where a bookmark leads, as an entry holds it; null where it is malformed or out of its limits. */
  parseTo: (value: unknown): BookmarkTo | null => {
    if (!isRecord(value)) return null;
    if ('address' in value) {
      if (typeof value.address !== 'string') return null;
      // An address is held as a reader opens it, as an added link's: one written otherwise was never this app's.
      const target = LinkTarget.ofAddress(value.address);
      return target.kind === 'address' && target.address === value.address
        ? { address: target.address }
        : null;
    }
    const page = PageName.parse(value.page);
    const { top, zoom } = value;
    const topOk = top === null || (isFinite(top) && Math.abs(top) <= PDF_MAX_COORDINATE);
    const zoomOk =
      zoom === null ||
      (isFinite(zoom) && zoom >= PDF_BOOKMARK_ZOOM_RANGE[0] && zoom <= PDF_BOOKMARK_ZOOM_RANGE[1]);
    return page && topOk && zoomOk ? { page, top, zoom } : null;
  },
  /** An entry as read: each property that is malformed read as none. */
  parseEntry: (value: unknown): BookmarkEntry | null => {
    if (!isRecord(value)) return null;
    const parent = value.parent === null ? null : (Bookmarks.parseId(value.parent) ?? undefined);
    const rank = PageOrder.parseRank(value.rank);
    const to = Bookmarks.parseTo(value.to) ?? undefined;
    return {
      ...(Bookmarks.isTitle(value.title) ? { title: value.title } : {}),
      ...(parent !== undefined ? { parent } : {}),
      ...(rank ? { rank } : {}),
      ...(to ? { to } : {}),
      ...(typeof value.bold === 'boolean' ? { bold: value.bold } : {}),
      ...(typeof value.italic === 'boolean' ? { italic: value.italic } : {}),
      ...(value.colour === null || Bookmarks.isColour(value.colour)
        ? { colour: value.colour }
        : {}),
      ...(value.deleted === true ? { deleted: true as const } : {}),
    };
  },
  isColour: (value: unknown): value is string => typeof value === 'string' && COLOUR.test(value),
  /** A look with an entry's over it. */
  lookOf: (look: BookmarkLook, entry: BookmarkEntry): BookmarkLook => ({
    bold: entry.bold ?? look.bold,
    italic: entry.italic ?? look.italic,
    colour: entry.colour !== undefined ? entry.colour : look.colour,
  }),
  /** Where a bookmark set here leads, as a link of the document would. */
  targetOf: (to: BookmarkTo): LinkTarget =>
    'address' in to
      ? { kind: 'address', address: to.address }
      : { kind: 'place', page: to.page, x: null, y: to.top },
  /**
   * Whether a bookmark leading to `target` may be given a destination or an address: one leading to a place, to an
   * address or nowhere; never one that runs another action.
   */
  takesDestination: (target: LinkTarget | null): boolean =>
    target === null ||
    target.kind === 'place' ||
    target.kind === 'place-deleted' ||
    target.kind === 'address',

  /**
   * The outline shown: the file's bookmarks, each entry over its own, those added placed under their parents, every
   * parent's bookmarks in rank order (the file's at their own place until moved); a bookmark deleted, and those under
   * it, left out. An added one whose parent is none, deleted or under it stands at the top level.
   */
  shown: (
    file: readonly FileBookmark[],
    entries: ReadonlyMap<BookmarkId, BookmarkEntry>,
  ): ShownBookmark[] => {
    const root: Node = {
      id: null,
      title: '',
      target: null,
      parent: null,
      rank: '',
      look: PLAIN_BOOKMARK,
      deleted: false,
      children: [],
    };
    const byId = new Map<BookmarkId, Node>();
    // The file's, nested by depth, each at its own place among its parent's.
    const stack: Node[] = [root];
    for (const item of file) {
      const parent = stack[Math.min(item.depth, stack.length - 1)]!;
      const id = item.id ?? null;
      const node: Node = {
        id: id && !byId.has(id) ? id : null,
        title: item.title,
        target: item.target,
        parent,
        rank: PageOrder.ownRank(parent.children.length),
        look: item.look ?? PLAIN_BOOKMARK,
        deleted: false,
        children: [],
      };
      parent.children.push(node);
      if (node.id) byId.set(node.id, node);
      stack.length = Math.min(item.depth, stack.length - 1) + 1;
      stack.push(node);
    }
    // Those added, then every entry over its bookmark.
    for (const [id, entry] of entries) {
      if (!Bookmarks.isAdded(id) || byId.has(id) || !entry.title || !entry.rank) continue;
      byId.set(id, {
        id,
        title: entry.title,
        target: entry.to ? Bookmarks.targetOf(entry.to) : null,
        parent: null,
        rank: entry.rank,
        look: PLAIN_BOOKMARK,
        deleted: false,
        children: [],
      });
    }
    const under = (node: Node, maybe: Node): boolean => {
      for (let up: Node | null = maybe; up; up = up.parent) if (up === node) return true;
      return false;
    };
    for (const [id, entry] of entries) {
      const node = byId.get(id);
      if (!node) continue;
      if (entry.title) node.title = entry.title;
      if (entry.to) node.target = Bookmarks.targetOf(entry.to);
      if (entry.rank) node.rank = entry.rank;
      node.look = Bookmarks.lookOf(node.look, entry);
      if (entry.deleted) node.deleted = true;
    }
    // Parents last, so a parent added is placed before its children name it.
    for (const [id, entry] of entries) {
      const node = byId.get(id);
      if (!node) continue;
      const added = Bookmarks.isAdded(id);
      if (entry.parent === undefined && !added) continue;
      const named = entry.parent ? byId.get(entry.parent) : undefined;
      const parent = named && !under(node, named) ? named : root;
      if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1);
      node.parent = parent;
      parent.children.push(node);
    }
    const shown: ShownBookmark[] = [];
    const emit = (node: Node, depth: number, parent: BookmarkId | null): number => {
      let count = 0;
      const ordered = [...node.children].sort(
        (a, b) => compareRank(a.rank, b.rank) || ((a.id ?? '') < (b.id ?? '') ? -1 : 1),
      );
      for (const child of ordered) {
        if (child.deleted || depth >= PDF_MAX_TREE_DEPTH) continue;
        const at = shown.length;
        shown.push({
          id: child.id,
          title: child.title,
          depth,
          target: child.target,
          parent,
          under: 0,
          look: child.look,
          rank: child.rank,
        });
        const below = emit(child, depth + 1, child.id);
        shown[at] = { ...shown[at]!, under: below };
        count += 1 + below;
      }
      return count;
    };
    emit(root, 0, null);
    return shown;
  },

  /** The rank a bookmark added last under `parent` takes: after every bookmark shown under it. */
  lastRank: (
    file: readonly FileBookmark[],
    entries: ReadonlyMap<BookmarkId, BookmarkEntry>,
    parent: BookmarkId | null,
  ): string => {
    const shown = Bookmarks.shown(file, entries);
    const siblings = shown.filter((bookmark) => bookmark.parent === parent).length;
    // Above every rank the parent's bookmarks stand at: their own places, or ranks set between them.
    const ranks = [
      ...[...entries.values()].flatMap((entry) => (entry.rank ? [entry.rank] : [])),
      PageOrder.ownRank(Math.max(siblings, file.length)),
    ].sort(compareRank);
    return rankBetween(ranks[ranks.length - 1]!, null);
  },
} as const;
