// A PDF changeset's Editing operations (docs/specs/035-pdf-documents/agents.md "How a changeset is written"): pages
// turned, moved, deleted, inserted blank and inserted from another PDF document, bookmarks added, renamed, moved and deleted, and properties set, each made
// as a person's in the surface makes it (organising-pages.md, document-tools.md), on the live changes as the operations
// before it left them. Page numbers count the pages as they stand before the operation.
import type * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import { BookmarkMoves } from '../bookmark-moves';
import { Bookmarks, type BookmarkId } from '../bookmarks';
import type { OutlineItem } from '../engine-contract';
import { PDF_MAX_PAGES, PDF_NAME_MAX_CHARS, PDF_PROPERTY_MAX_CHARS } from '../limits';
import { PdfLiveChanges } from '../live-changes';
import { labelsPassedOn } from '../page-label-passing';
import type { PageLabelStarts } from '../page-labels';
import type { PageName } from '../page-name';
import { PageCopy } from '../page-copy';
import { PageOrder } from '../page-order';
import type { PageTurn } from '../page-reading';
import { PageSource } from '../page-source';
import { PdfChange, PdfChangeset } from '../pdf-change';
import { refused, type Outcome } from './outcome';
import type { PdfOp, PdfPageList } from './pdf-ops';

/** The origin of an agent's transaction, so no editor's own undo takes it. */
export const AGENT_PDF_ORIGIN = 'agent-pdf-changeset';

/** What an Editing operation reads besides the live changes. */
export type EditingContext = {
  readonly doc: Y.Doc;
  /** The stored file's pages by name in its own order, and each one's own turn. */
  readonly storedFile: {
    readonly names: readonly PageName[];
    readonly turns: ReadonlyMap<PageName, PageTurn>;
  };
  /** The stored file's bookmarks, each with its id, as the engine reads them. */
  readonly outline: readonly OutlineItem[];
  /** The stored file's own label ranges; null where they were not read. */
  readonly fileLabels: PageLabelStarts | null;
  /** The pages as read, for a blank page's size and a bookmark's top. */
  readonly pages: readonly {
    readonly name: PageName;
    readonly box: readonly [number, number, number, number];
    readonly turn: PageTurn;
  }[];
  readonly author: { readonly name: string };
  /** The stored file the live changes stand on: named the first time anything is changed. */
  readonly stored: { readonly blob: BlobKey; readonly pages: number };
  /** The PDF documents insert-from names, by id, each as its bake was kept; absent where none is named. */
  readonly insertFiles?: ReadonlyMap<string, PdfInsertFile>;
};

/** Another PDF document's bake, as insert-from inserts it: the blob it is kept as, and its pages. */
export type PdfInsertFile = { readonly file: BlobKey; readonly pages: number };

type EditingOp = Extract<PdfOp, { op: `pages-${string}` | `bookmark-${string}` | 'properties' }>;

const orderOf = (ctx: EditingContext): PageName[] =>
  PdfLiveChanges.pageOrder(ctx.doc, ctx.storedFile.names);

const ranked = (ctx: EditingContext) =>
  PageOrder.ranked(ctx.storedFile.names, PdfLiveChanges.pagePlaces(ctx.doc));

/** Makes the changes, or names why the live changes refused them; every Editing operation writes through it. */
export function write(ctx: EditingContext, changes: readonly PdfChange[], line: string): Outcome {
  if (changes.length === 0) return { line };
  if (!PdfLiveChanges.stored(ctx.doc))
    PdfLiveChanges.setStored(ctx.doc, ctx.stored, AGENT_PDF_ORIGIN);
  const made = PdfChangeset.apply(ctx.doc, changes, AGENT_PDF_ORIGIN);
  if (made.ok) return { line };
  return made.refusal === 'pdf_certified'
    ? refused('pdf_certified', 'the file is certified against this change')
    : refused('invalid_operation', `the PDF refused the change: ${made.refusal}`);
}

/** The pages a list names in the order as it stands, or why one is none of them. */
function named(order: readonly PageName[], pages: PdfPageList): PageName[] | Outcome {
  const past = pages.numbers.find((number) => number > order.length);
  if (past !== undefined)
    return refused(
      'page_not_found',
      `the PDF has ${order.length} ${order.length === 1 ? 'page' : 'pages'}; page ${past} is none of them`,
    );
  return pages.numbers.map((number) => order[number - 1]!);
}

const isNames = (value: PageName[] | Outcome): value is PageName[] => Array.isArray(value);

function rotate(ctx: EditingContext, op: Extract<PdfOp, { op: 'pages-rotate' }>): Outcome {
  const names = named(orderOf(ctx), op.pages);
  if (!isNames(names)) return names;
  const live = PdfLiveChanges.pageTurns(ctx.doc);
  const changes = names.flatMap((name): PdfChange[] => {
    const now = live.get(name) ?? ctx.storedFile.turns.get(name) ?? 0;
    const change = PdfChange.turnPage(
      name,
      PdfLiveChanges.pageEntry(ctx.doc, name),
      ((now + op.turn) % 360) as PageTurn,
    );
    return change ? [change] : [];
  });
  return write(ctx, changes, `rotated ${op.pages.written}`);
}

function move(ctx: EditingContext, op: Extract<PdfOp, { op: 'pages-move' }>): Outcome {
  const before = orderOf(ctx);
  const names = named(before, op.pages);
  if (!isNames(names)) return names;
  const target = named(before, { numbers: [op.at], written: String(op.at) });
  if (!isNames(target)) return target;
  const gap = op.at - 1 + (op.side === 'after' ? 1 : 0);
  const ranks = PageOrder.moveRanks(ranked(ctx), names, gap);
  const changes = [...ranks].flatMap(([page, rank]): PdfChange[] => {
    const change = PdfChange.movePage(page, PdfLiveChanges.pageEntry(ctx.doc, page), rank);
    return change ? [change] : [];
  });
  const line = `moved ${op.pages.written}`;
  if (changes.length === 0) return { line };
  const moved = write(ctx, changes, line);
  if ('refused' in moved) return moved;
  return write(ctx, labelsPassedOn(ctx.doc, ctx.fileLabels, before, orderOf(ctx), names), line);
}

function remove(ctx: EditingContext, op: Extract<PdfOp, { op: 'pages-delete' }>): Outcome {
  const before = orderOf(ctx);
  const names = named(before, op.pages);
  if (!isNames(names)) return names;
  if (names.length === before.length)
    return refused('last_page', 'a PDF keeps at least one page: this deletes every page');
  const changes = names.flatMap((name): PdfChange[] => {
    const change = PdfChange.deletePage(
      name,
      PdfLiveChanges.pageEntry(ctx.doc, name),
      ctx.author.name,
    );
    return change ? [change] : [];
  });
  const line = `deleted ${op.pages.written}`;
  const deleted = write(ctx, changes, line);
  if ('refused' in deleted) return deleted;
  return write(ctx, labelsPassedOn(ctx.doc, ctx.fileLabels, before, orderOf(ctx), names), line);
}

/** A page's size as shown, its turn applied, as the pages were read; null for a page not read. */
function shownSize(ctx: EditingContext, name: PageName) {
  const page = ctx.pages.find((each) => each.name === name);
  if (!page) return null;
  const [left, bottom, right, top] = page.box;
  const turned = (PdfLiveChanges.pageTurns(ctx.doc).get(name) ?? page.turn) % 180 !== 0;
  const [width, height] = [right - left, top - bottom];
  return turned ? { width: height, height: width } : { width, height };
}

function insertBlank(
  ctx: EditingContext,
  op: Extract<PdfOp, { op: 'pages-insert-blank' }>,
  newId: () => string,
): Outcome {
  const order = orderOf(ctx);
  if (op.at > order.length)
    return refused(
      'page_not_found',
      `the PDF has ${order.length} ${order.length === 1 ? 'page' : 'pages'}; page ${op.at} is none of them`,
    );
  if (order.length + 1 > PDF_MAX_PAGES)
    return refused('too_many_pages', `a PDF holds at most ${PDF_MAX_PAGES} pages`);
  const gap = op.at - 1 + (op.side === 'after' ? 1 : 0);
  // The size of the page before it as shown, or of the first page's at the start.
  const like = shownSize(ctx, order[gap - 1] ?? order[0]!) ?? { width: 612, height: 792 };
  const { ranks, moved } = PageOrder.insertRanks(ranked(ctx), 1, gap);
  const name: PageName = `n:${newId()}`;
  const changes: PdfChange[] = [
    PdfChange.insertPage(name, {
      rank: ranks[0]!,
      from: PageSource.blank(like.width, like.height),
    }),
  ];
  for (const [page, rank] of moved) {
    const change = PdfChange.movePage(page, PdfLiveChanges.pageEntry(ctx.doc, page), rank);
    if (change) changes.push(change);
  }
  return write(ctx, changes, `inserted page ${gap + 1}`);
}

/** Every page of another PDF document's bake, beside page `at`, under the document's next copy number. */
function insertFrom(
  ctx: EditingContext,
  op: Extract<PdfOp, { op: 'pages-insert-from' }>,
  newId: () => string,
): Outcome {
  const inserted = ctx.insertFiles?.get(op.document);
  if (!inserted)
    return refused('invalid_operation', `the PDF document ${op.document} was not read`);
  const order = orderOf(ctx);
  if (op.at > order.length)
    return refused(
      'page_not_found',
      `the PDF has ${order.length} ${order.length === 1 ? 'page' : 'pages'}; page ${op.at} is none of them`,
    );
  if (order.length + inserted.pages > PDF_MAX_PAGES)
    return refused('too_many_pages', `a PDF holds at most ${PDF_MAX_PAGES} pages`);
  const gap = op.at - 1 + (op.side === 'after' ? 1 : 0);
  const copy = PageCopy.nextCopy(PdfLiveChanges.pagePlaces(ctx.doc));
  const { ranks, moved } = PageOrder.insertRanks(ranked(ctx), inserted.pages, gap);
  const changes: PdfChange[] = ranks.map((rank, index) =>
    PdfChange.insertPage(`n:${newId()}`, { rank, from: { file: inserted.file, index }, copy }),
  );
  for (const [page, rank] of moved) {
    const change = PdfChange.movePage(page, PdfLiveChanges.pageEntry(ctx.doc, page), rank);
    if (change) changes.push(change);
  }
  const [first, last] = [gap + 1, gap + inserted.pages];
  return write(
    ctx,
    changes,
    first === last ? `inserted page ${first}` : `inserted pages ${first}-${last}`,
  );
}

/** The bookmarks shown now. */
const outlineOf = (ctx: EditingContext) =>
  Bookmarks.shown(ctx.outline, PdfLiveChanges.bookmarks(ctx.doc));

/** The one bookmark a title names, case ignored, by its index in the outline shown; or why not one. */
function bookmarkNamed(ctx: EditingContext, title: string): number | Outcome {
  const wanted = title.trim().toLowerCase();
  const outline = outlineOf(ctx);
  const hits = outline.flatMap((bookmark, at) =>
    bookmark.title.trim().toLowerCase() === wanted ? [at] : [],
  );
  if (hits.length === 0)
    return refused(
      'bookmark_not_found',
      `the PDF has no bookmark ${JSON.stringify(title)}; read the outline view`,
    );
  if (hits.length > 1)
    return refused(
      'bookmark_ambiguous',
      `${hits.length} bookmarks are titled ${JSON.stringify(title)}; rename one in the editor first`,
    );
  const at = hits[0]!;
  if (outline[at]!.id === null)
    return refused(
      'bookmark_not_found',
      `the bookmark ${JSON.stringify(title)} cannot be changed here: the file holds it past what LiveDoc reads`,
    );
  return at;
}

const held = (ctx: EditingContext, id: BookmarkId): boolean =>
  ctx.doc.getMap<unknown>('document').has(Bookmarks.keyOf(id));

const titleOf = (title: string): string => title.trim().slice(0, PDF_NAME_MAX_CHARS);

function bookmark(
  ctx: EditingContext,
  op: Extract<PdfOp, { op: `bookmark-${string}` }>,
  newId: () => string,
): Outcome {
  if (op.op === 'bookmark-add') {
    const order = orderOf(ctx);
    if (op.page > order.length)
      return refused(
        'page_not_found',
        `the PDF has ${order.length} ${order.length === 1 ? 'page' : 'pages'}; page ${op.page} is none of them`,
      );
    const page = order[op.page - 1]!;
    const top = ctx.pages.find((each) => each.name === page)?.box[3] ?? null;
    const id: BookmarkId = `n:${newId()}`;
    const entry = {
      title: titleOf(op.title),
      parent: null,
      rank: Bookmarks.lastRank(ctx.outline, PdfLiveChanges.bookmarks(ctx.doc), null),
      to: { page, top, zoom: null },
    };
    return write(
      ctx,
      [PdfChange.bookmark(id, false, entry)],
      `added bookmark ${JSON.stringify(entry.title)}`,
    );
  }
  const at = bookmarkNamed(ctx, op.title);
  if (typeof at !== 'number') return at;
  const outline = outlineOf(ctx);
  const id = outline[at]!.id!;
  switch (op.op) {
    case 'bookmark-rename': {
      return write(
        ctx,
        [PdfChange.bookmark(id, held(ctx, id), { title: titleOf(op.to) })],
        `renamed bookmark ${JSON.stringify(op.title)}`,
      );
    }
    case 'bookmark-delete':
      return write(
        ctx,
        [PdfChange.bookmark(id, held(ctx, id), { deleted: true })],
        `deleted bookmark ${JSON.stringify(op.title)}`,
      );
    case 'bookmark-move': {
      const other = bookmarkNamed(ctx, op.other);
      if (typeof other !== 'number') return other;
      const place = BookmarkMoves.dropPlace(outline, at, other, op.side);
      const moves = place ? BookmarkMoves.moveTo(outline, at, place) : [];
      if (!place)
        return refused(
          'bookmark_move_invalid',
          `${JSON.stringify(op.title)} cannot stand ${op.side} ${JSON.stringify(op.other)}: never under itself, nor nested too deep`,
        );
      return write(
        ctx,
        moves.map(({ id: moved, entry }) => PdfChange.bookmark(moved, held(ctx, moved), entry)),
        `moved bookmark ${JSON.stringify(op.title)}`,
      );
    }
  }
}

function properties(ctx: EditingContext, op: Extract<PdfOp, { op: 'properties' }>): Outcome {
  const value = op.value.slice(0, PDF_PROPERTY_MAX_CHARS);
  const changes = PdfChange.setProperties(ctx.doc.getMap<unknown>('document').has('properties'), {
    standard: { [op.key]: value },
    custom: new Map(),
    drop: [],
  });
  return write(ctx, changes, `set ${op.key}`);
}

/** Applies one Editing operation, or names why it was refused. */
export function applyEditing(ctx: EditingContext, op: EditingOp, newId: () => string): Outcome {
  switch (op.op) {
    case 'pages-rotate':
      return rotate(ctx, op);
    case 'pages-move':
      return move(ctx, op);
    case 'pages-delete':
      return remove(ctx, op);
    case 'pages-insert-blank':
      return insertBlank(ctx, op, newId);
    case 'pages-insert-from':
      return insertFrom(ctx, op, newId);
    case 'properties':
      return properties(ctx, op);
    default:
      return bookmark(ctx, op, newId);
  }
}
