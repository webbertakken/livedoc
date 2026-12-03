// `notebook import` of a board's PDF written on (docs/specs/020-import-export/remarkable-import.md "Notes on a board",
// "Notebook origin" board notes): the PDF's `LiveDocBoard` key names the board; the board page's notes land on its
// tab's notes layer by a replace scoped to that layer, and the board's notes record says what the import left, so a
// person's edit to the layer since is refused by name (exit 5) unless `--replace-edited`, or `--as-new` makes a layer.
import type { NotebookImportAnswer, VerbContext } from '@livedoc/agent-verbs';
import { ApiError } from '@livedoc/api-client';
import {
  NOTEBOOK_NOTES_MAX,
  type ChangesetResponse,
  type NotebookNote,
  type TabSummary,
} from '@livedoc/api-schema';
import {
  layerFingerprint,
  resolveLayerId,
  tabLayers,
  type Element,
  type Layer,
} from '@livedoc/document';
import { readInfoEntry } from '@livedoc/pdf-documents/info';
import {
  landBoardNotes,
  LIVEDOC_BOARD_KEY,
  notesLayerName,
  readBoardKey,
  RM_NOTES_LAYER,
  RM_REJECTION_COPY,
  type BoardKey,
  type RmNotebook,
} from '@livedoc/remarkable';
import type { NotebookImportInput } from './import';
import { datesOf, docPath, editedRefusal, refuse, SUMMARY } from './shared';

type BoardTab = { name: string; rev: number; layers?: Layer[]; elements: Element[] };
type Board = {
  name: string;
  notes: NotebookNote[];
  tab: BoardTab & { id: string };
};

const tabPathOf = (key: BoardKey) =>
  `${docPath(key.documentId)}/tabs/${encodeURIComponent(key.tabId)}`;

/** The api's refusals that say the board is not the caller's to write, or is gone. */
const GONE: ReadonlySet<number> = new Set([403, 404, 410]);

function boardNotFound(ctx: VerbContext, key: BoardKey, why: string) {
  ctx.log(`notebook board not found ${key.documentId} ${key.tabId}: ${why}`);
  // Exit 1, a rejection of the file (remarkable-import.md "What the CLI prints"), not the api's own 404.
  return refuse(
    400,
    'board-not-found',
    RM_REJECTION_COPY['board-not-found'],
    'the board was deleted, or this token cannot edit it',
  );
}

// The key a PDF carries, or the refusal an annotated PDF without one has always had.
async function keyOf(ctx: VerbContext, notebook: RmNotebook): Promise<BoardKey> {
  const { kind, bytes } = notebook.annotated!;
  const text = kind === 'pdf' && bytes ? await readInfoEntry(bytes, LIVEDOC_BOARD_KEY) : null;
  const key = text === null ? null : readBoardKey(text);
  if (key) return key;
  ctx.log(`notebook board no key (${kind}${text === null ? '' : ', unreadable'})`);
  throw refuse(
    400,
    'annotated-pdf',
    RM_REJECTION_COPY['annotated-pdf'],
    'a board sent with livedoc notebook send imports back',
  );
}

// The document and tab the key names, as the caller may read them; gone or not theirs is board-not-found.
async function boardOf(ctx: VerbContext, key: BoardKey): Promise<Board> {
  try {
    const { document } = await ctx.api.json<{
      document: { name: string; tabs: TabSummary[]; notebookNotes?: NotebookNote[] | null };
    }>(docPath(key.documentId));
    if (!document.tabs.some((t) => t.id === key.tabId))
      throw boardNotFound(ctx, key, 'no such tab');
    const { tab } = await ctx.api.json<{ tab: BoardTab }>(tabPathOf(key));
    return {
      name: document.name,
      notes: document.notebookNotes ?? [],
      tab: { ...tab, id: key.tabId },
    };
  } catch (err) {
    if (err instanceof ApiError && GONE.has(err.status))
      throw boardNotFound(ctx, key, `${err.status}`);
    throw err;
  }
}

/** A layer's elements, in z-order. */
const elementsOn = (tab: BoardTab, layerId: string) => {
  const layers = tabLayers(tab.layers);
  return tab.elements.filter((el) => resolveLayerId(el.layerId, layers) === layerId);
};

/** The topmost layer of a name, as a scoped replace finds it. */
const layerNamed = (tab: BoardTab, name: string) =>
  tabLayers(tab.layers).findLast((l) => l.name === name);

type Plan =
  | { kind: 'unchanged'; layer: string }
  | { kind: 'write'; layer: string; action: 'created' | 'replaced'; base: number | null };

// What the import does with the tab as it is now and the record of the last import.
function planOf(
  board: Board,
  record: NotebookNote | null,
  input: { modifiedAt: number; asNew: boolean; replaceEdited: boolean },
): Plan {
  const { tab } = board;
  const names = tabLayers(tab.layers).map((l) => l.name);
  if (input.asNew)
    return { kind: 'write', layer: notesLayerName(names, true), action: 'created', base: null };
  const layer = record ? tabLayers(tab.layers).find((l) => l.id === record.layerId) : undefined;
  if (record) {
    // A layer gone is edited since (R35).
    const now = layer ? layerFingerprint(elementsOn(tab, layer.id)) : null;
    const edited = now !== record.fingerprint;
    if (layer && !edited && record.modifiedAt === input.modifiedAt)
      return { kind: 'unchanged', layer: layer.name };
    if (edited && !input.replaceEdited) throw editedRefusal([{ tabId: tab.id, name: tab.name }]);
  }
  const name = layer?.name ?? RM_NOTES_LAYER;
  return {
    kind: 'write',
    layer: name,
    action: layerNamed(tab, name) ? 'replaced' : 'created',
    base: input.replaceEdited ? null : tab.rev,
  };
}

export async function importBoardNotes(
  ctx: VerbContext,
  input: NotebookImportInput,
  notebook: RmNotebook,
): Promise<NotebookImportAnswer> {
  const key = await keyOf(ctx, notebook);
  if (input.name !== undefined || input.in !== undefined)
    ctx.log('notebook board takes no --name or --in: the board keeps its own');
  const landed = landBoardNotes(notebook, key, {
    mintId: ctx.newId,
    log: (message, details) => ctx.log(`${message} ${JSON.stringify(details)}`),
  });
  if (!landed.ok)
    throw refuse(400, landed.rejection, landed.message, 'the PDF’s page could not be read');
  const { modifiedAt } = datesOf(notebook, ctx.now());
  const board = await boardOf(ctx, key);
  const tabRecord = board.notes.find((n) => n.notebookId === notebook.id && n.tabId === key.tabId);
  const plan = planOf(board, tabRecord ?? null, {
    modifiedAt,
    asNew: input.asNew === true,
    replaceEdited: input.replaceEdited === true,
  });
  const answer = (action: NotebookImportAnswer['action'], rev: number | null) => {
    ctx.log(
      `notebook board ${key.documentId} ${key.tabId} ${action} layer ${JSON.stringify(plan.layer)} ${landed.elements.length} elements`,
    );
    return {
      target: 'board' as const,
      action,
      dryRun: input.dryRun === true,
      documentId: key.documentId,
      url: `${ctx.host}/document/${key.documentId}`,
      name: board.name,
      notebookId: notebook.id,
      notebookModifiedAt: modifiedAt,
      layer: plan.layer,
      tabs: [{ pageId: landed.pageId, tabId: key.tabId, name: board.tab.name, action, rev }],
      report: { ...landed.report, pages: notebook.pages.length, pageErrors: [] },
    };
  };
  if (plan.kind === 'unchanged') return answer('unchanged', board.tab.rev);
  if (input.dryRun) return answer(plan.action, null);
  let rev: number;
  try {
    const made = await ctx.api.json<ChangesetResponse>(`${tabPathOf(key)}/changesets`, {
      method: 'POST',
      body: JSON.stringify({
        replace: { elements: landed.elements, layer: plan.layer },
        ...(plan.base === null ? {} : { base: { rev: plan.base } }),
        summary: SUMMARY,
      }),
    });
    rev = made.changeset!.rev;
  } catch (err) {
    if (err instanceof ApiError && (err.status === 409 || err.status === 412))
      throw editedRefusal([{ tabId: key.tabId, name: board.tab.name }]);
    if (err instanceof ApiError && GONE.has(err.status))
      throw boardNotFound(ctx, key, `write ${err.status}`);
    throw err;
  }
  // The record of what this import left: the layer as the api holds it now, its elements fingerprinted in z-order.
  const { tab } = await ctx.api.json<{ tab: BoardTab }>(tabPathOf(key));
  const layer = layerNamed(tab, plan.layer)!;
  const note: NotebookNote = {
    notebookId: notebook.id,
    modifiedAt,
    tabId: key.tabId,
    layerId: layer.id,
    fingerprint: layerFingerprint(elementsOn(tab, layer.id)),
  };
  // One entry per notebook; past the cap the oldest leave (R28).
  const others = board.notes.filter((n) => n.notebookId !== notebook.id);
  const notebookNotes = [...others, note].slice(-NOTEBOOK_NOTES_MAX);
  await ctx.api.json(docPath(key.documentId), {
    method: 'PUT',
    body: JSON.stringify({ notebookNotes }),
  });
  return answer(plan.action, rev);
}
