// The item routes' shared parts (item-routes.ts, item-patches-route.ts, item-comment-routes.ts): who the caller is
// and what they reach, the refusals, the writer's signature and the room relay. A body is read by @livedoc/items'
// write checks (write-checks.ts), which an offline document runs too.
import { isSafeColourValue, itemForRoom, itemForViewer } from '@livedoc/document';
import {
  isArchived,
  isTrashed,
  itemIdsShownOnTab,
  tabShowsCard,
  tabShowsEveryCard,
  itemPersonId,
  statusExcluded,
  typesOf,
  type Item,
  type ItemPerson,
  type ItemRejection,
  type ItemTypeCatalogue,
} from '@livedoc/items';
import {
  getDocumentItemTypesAtRev,
  getDocumentMeta,
  getParticipant,
  getTab,
  listItems,
  lockedTabIds,
  planElementsByTab,
  type DocumentMeta,
} from '../db';
import { forbidden, json, notFound } from '../responses';
import { relayItems } from '../room-client';
import { tabLockedResponse } from '../tab-lock';
import {
  deniedOnTab,
  gateEdit,
  gateGrant,
  gateParticipate,
  gateRead,
  missingDocument,
  requireOwner,
  type DocumentRouteContext,
} from './context';

// `comment` is a Participant's as `participate` is, and a locked tab still takes it.
type Level = 'read' | 'comment' | 'participate' | 'edit';

// What the item routes need of their document: its gate's row (D1) and its card types (the room).
export type ItemDocument = DocumentMeta & {
  itemTypes: ItemTypeCatalogue | null;
  itemTypesRev: number;
};

export type ItemCaller = {
  documentId: string;
  owner: string;
  // What they came to do; absent on a new document's seed, which no lock holds.
  level?: Level;
  // The document, for the gates a comment delete checks (item-comment-routes.ts); absent on a new document's
  // seed, which writes no comments.
  doc?: ItemDocument;
  // The item ids the caller may touch, when their grant is confined to one tab.
  scope: Set<string> | null;
  // Whether that tab shows every card (a board or plan view on it), so a card the caller makes stays in its scope.
  scopeTakesNew?: boolean;
  // The store as read to work out that scope, so a list does not read it twice.
  items?: Item[];
  // Whether the caller holds edit, once a write has had to ask (isItemEditor).
  editor?: boolean;
};

const GATES = {
  read: gateRead,
  comment: gateParticipate,
  participate: gateParticipate,
  edit: gateEdit,
} as const;

export function rejected(error: ItemRejection, field?: string): Response {
  console.info('[items] items.rejected', { error, field });
  return json({ error, ...(field ? { field } : {}) }, { status: 400 });
}

export const itemNotFound = () => json({ error: 'item_not_found' }, { status: 404 });

// An item moved into a status its card type leaves out: statusExcluded against the document's types.
export function excludedStatus(
  caller: ItemCaller,
  next: Item,
  before: Item,
  undo: boolean,
): boolean {
  return statusExcluded(typesOf(caller.doc?.itemTypes), next, before, undo);
}
// A Participant works with cards but never deletes one (docs/specs/013-workspace/share-roles.md "What a
// Participant changes"): moving a card into or out of the Trash or the Archive, and restoring one whole (its votes,
// thread and key, an Editor's undo), needs an Editor. Asked only when a write does that, so an ordinary card edit
// pays for no second gate.
export function retiresItem(before: Item, next: Item): boolean {
  return isTrashed(before) !== isTrashed(next) || isArchived(before) !== isArchived(next);
}

export async function isItemEditor(
  ctx: DocumentRouteContext,
  caller: ItemCaller,
): Promise<boolean> {
  if (caller.editor !== undefined) return caller.editor;
  const doc = caller.doc;
  const tabId = ctx.url.searchParams.get('tabId') ?? undefined;
  caller.editor =
    !!doc &&
    ((await gateEdit(ctx, caller.documentId, doc.ownerId, doc.teamId)) ||
      (!!tabId && (await gateEdit(ctx, caller.documentId, doc.ownerId, doc.teamId, tabId))));
  if (!caller.editor)
    console.info('[items] items.retire.refused', { documentId: caller.documentId });
  return caller.editor;
}

// The pause before a write's next attempt after a racing write took its key or rev: short and jittered, growing with
// the attempt, so a burst of writes spreads out rather than colliding again on every round (docs/specs/026-plan/
// items.md "Changing items").
export const ITEM_RETRY_PAUSE_MS = 15;
export const itemRetryPause = (attempt: number): Promise<void> =>
  new Promise((r) => setTimeout(r, ITEM_RETRY_PAUSE_MS * attempt * Math.random()));

export const itemBusy = () => {
  console.warn('[items] items.write.busy');
  return json(
    { error: 'item_busy', message: 'the item kept changing; try again' },
    { status: 409 },
  );
};

// The caller and their reach: the whole document, or (a tab-scoped grant) the items one tab shows.
export async function itemCaller(
  ctx: DocumentRouteContext,
  documentId: string,
  level: Level,
): Promise<ItemCaller | Response> {
  const owner = requireOwner(ctx);
  if (owner instanceof Response) return owner;
  const meta = await getDocumentMeta(ctx.env, documentId);
  if (!meta) return missingDocument(ctx, documentId);
  const doc: ItemDocument = { ...meta, ...(await getDocumentItemTypesAtRev(ctx.env, documentId)) };
  const gate = GATES[level];
  if (await gate(ctx, documentId, doc.ownerId, doc.teamId))
    return { documentId, owner, level, doc, scope: null };
  const tabId = ctx.url.searchParams.get('tabId');
  if (!tabId) {
    // A whole-document grant that falls short of the level (a view link writing) is refused
    // outright; a grant confined to one tab must name it.
    const grant = await gateGrant(ctx, documentId, doc.ownerId, doc.teamId);
    return grant && grant.tabScope === null ? forbidden() : deniedOnTab(ctx, doc);
  }
  if (!(await gate(ctx, documentId, doc.ownerId, doc.teamId, tabId))) return deniedOnTab(ctx, doc);
  const tab = await getTab(ctx.env, documentId, tabId);
  if (!tab) return notFound();
  if (tab.locked && changesCards(level)) return tabLockedResponse({ documentId, tabId }, 'items');
  const items = await listItems(ctx.env, documentId);
  return {
    documentId,
    owner,
    level,
    doc,
    scope: itemIdsShownOnTab(tab.elements, items),
    scopeTakesNew: tabShowsEveryCard(tab.elements),
    items,
  };
}

const changesCards = (level: Level): boolean => level === 'participate' || level === 'edit';

/**
 * The refusal of a change to these cards, or to a new one (`'new'`), that every tab showing them is locked for; null
 * when it may go on (docs/specs/006-document/locked-tabs.md "Cards"). A card is the document's, so one unlocked tab
 * that shows it is enough, and only a Participant is asked: an Editor may unlock.
 */
export async function lockedCards(
  ctx: DocumentRouteContext,
  caller: ItemCaller,
  ids: readonly string[] | 'new',
): Promise<Response | null> {
  if (caller.scope || !caller.doc || !caller.level || !changesCards(caller.level)) return null;
  const { ownerId, teamId } = caller.doc;
  if (await gateEdit(ctx, caller.documentId, ownerId, teamId)) return null;
  const locked = await lockedTabIds(ctx.env, caller.documentId);
  if (locked.size === 0) return null;
  const tabs = [...(await planElementsByTab(ctx.env, caller.documentId))];
  const holder = (shows: (elements: readonly object[]) => boolean): string | undefined => {
    const showing = tabs.filter(([, elements]) => shows(elements)).map(([id]) => id);
    return showing.every((id) => locked.has(id)) ? showing[0] : undefined;
  };
  const held =
    ids === 'new'
      ? holder(tabShowsEveryCard)
      : ids.map((id) => holder((elements) => tabShowsCard(elements, id))).find((id) => id);
  return held ? tabLockedResponse({ documentId: caller.documentId, tabId: held }, 'items') : null;
}

export async function writer(ctx: DocumentRouteContext, owner: string): Promise<ItemPerson> {
  const p = await getParticipant(ctx.env, owner);
  return {
    id: await itemPersonId(owner),
    name: p?.name ?? 'Someone',
    color: p?.color && isSafeColourValue(p.color) ? p.color : '#94a3b8',
  };
}

export function relay(
  ctx: DocumentRouteContext,
  documentId: string,
  upserts: Item[],
  removed: string[],
  rev: number,
) {
  ctx.waitUntil?.(
    relayItems(ctx.env, documentId, {
      kind: 'items',
      upserts: upserts.map(itemForRoom),
      removed,
      rev,
    }),
  );
}

// What a caller is answered with: their own comment author ids, nobody else's.
export const forCaller = (caller: ItemCaller, items: Item[]) =>
  items.map((i) => itemForViewer(i, caller.owner));
