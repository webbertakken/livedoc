// The sheet store's endpoints (docs/specs/029-sheets/sheet-store.md, docs/specs/029-sheets/sheet-store.md
// "Interfaces and
// contracts"): list, create (blank, filled or a copy) and delete under /api/documents/:id/sheets, and each sheet's
// writes (sheet-write-route.ts). People and agents use the same doors; every change reaches the room as an
// ordered `sheets` op.

import { reserveRows } from '../written-rows/tally';
import { ROWS_PER_CELL } from '../written-rows/weigh';
import { stampedBatch } from '../sheet-history/stamp';
import { submitSheetChangeset } from '../sheet-changesets/routes';
import type { SheetCreateRequest, SheetResponse, SheetsResponse } from '@livedoc/api-schema';
import {
  DOCUMENT_SHEETS_MAX,
  SHEET_CELLS_MAX,
  SHEET_TITLE_MAX,
  SHEET_WRITE_CELLS_MAX,
  SheetLimits,
  emptyLayout,
  isSheetId,
  makeSheetId,
  sheetFromJson,
  validateSheetCreate,
  withFreeTableNames,
  type SheetCellJson,
  type SheetJson,
  type SheetLayout,
  type SheetPerson,
} from '@livedoc/sheets';
import {
  copySheetStatements,
  deleteSheetStatement,
  documentSheetTotals,
  getTab,
  insertSheetStatements,
  listSheetHeads,
  listSheets,
  readSheetHead,
} from '../db';
import { isTabLocked } from '../db/locked-tabs';
import { tabLockedResponse } from '../tab-lock';
import { sheetDeleteWhenUnreferencedStatements, sheetKeepStatement } from '../db/sheet-refs';
import { documentTabOrder, isSpreadsheet, readWorkbook } from '../db/workbook';
import { json, methodNotAllowed, noContent } from '../responses';
import { readBody, type DocumentRouteContext } from './context';
import { writer } from './item-route-kit';
import {
  copiedTables,
  newGridProblem,
  relaySheet,
  sheetCaller,
  sheetNotFound,
  sheetRejected,
  type SheetCaller,
} from './sheet-route-kit';
import { sheetCells } from './sheet-page-routes';
import { writeSheet } from './sheet-write-route';
import { importSheetThreads, listSheetThreads, writeSheetThread } from './sheet-thread-routes';

const IDS_PER_GET_MAX = 50;

async function list(ctx: DocumentRouteContext, documentId: string): Promise<Response> {
  const caller = await sheetCaller(ctx, documentId, 'read');
  if (caller instanceof Response) return caller;
  const tabId = ctx.url.searchParams.get('tabId') ?? undefined;
  const idsParam = ctx.url.searchParams.get('ids');
  const ids = idsParam ? idsParam.split(',').filter(Boolean) : undefined;
  if (ids && (ids.length > IDS_PER_GET_MAX || !ids.every(isSheetId)))
    return sheetRejected('write_invalid');
  const [stored, workbook] = await Promise.all([
    listSheets(ctx.env, documentId, ids ? { ids } : tabId ? { tabId } : {}),
    readWorkbook(ctx.env, documentId),
  ]);
  // A spreadsheet's sheets are its tabs', in tab order; a deleted tab's sheet only waits to expire.
  const all = workbook ? inTabOrder(stored, await documentTabOrder(ctx.env, documentId)) : stored;
  const sheets = caller.scopeTab ? all.filter((s) => s.tabId === caller.scopeTab) : all;
  const body: SheetsResponse = { sheets, workbook };
  return json(body);
}

function inTabOrder(sheets: SheetJson[], order: readonly string[]): SheetJson[] {
  const at = new Map(order.map((id, i) => [id, i]));
  return sheets.filter((s) => at.has(s.tabId)).sort((a, b) => at.get(a.tabId)! - at.get(b.tabId)!);
}

function titleTaken(
  heads: { id: string; title: string }[],
  title: string,
  except?: string,
): boolean {
  const lower = title.toLowerCase();
  return heads.some((h) => h.id !== except && h.title.toLowerCase() === lower);
}

type ReadCreate = { create: SheetCreateRequest } | { error: Response };

function readCreate(raw: unknown, maxCells = SHEET_WRITE_CELLS_MAX): ReadCreate {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
    return { error: sheetRejected('write_invalid') };
  const b = raw as Record<string, unknown>;
  if (typeof b.tabId !== 'string' || !b.tabId) return { error: sheetRejected('write_invalid') };
  if (typeof b.title !== 'string' || !b.title.trim() || b.title.trim().length > SHEET_TITLE_MAX)
    return { error: sheetRejected('title_invalid') };
  if (b.id !== undefined && !isSheetId(b.id)) return { error: sheetRejected('write_invalid') };
  if (b.copyOf !== undefined && !isSheetId(b.copyOf))
    return { error: sheetRejected('write_invalid') };
  if (b.cells !== undefined && !Array.isArray(b.cells))
    return { error: sheetRejected('write_invalid') };
  if (b.restore !== undefined && b.restore !== true)
    return { error: sheetRejected('write_invalid') };
  // A restore puts back a whole sheet the editor held, so it takes a whole sheet's cells (as a seed does).
  const cap = b.restore === true ? SHEET_CELLS_MAX : maxCells;
  if (Array.isArray(b.cells) && b.cells.length > cap)
    return { error: sheetRejected('write_too_large', 413) };
  return {
    create: {
      tabId: b.tabId,
      title: b.title.trim(),
      ...(typeof b.id === 'string' ? { id: b.id } : {}),
      ...(typeof b.copyOf === 'string' ? { copyOf: b.copyOf } : {}),
      ...(b.layout !== undefined ? { layout: b.layout as SheetLayout } : {}),
      ...(b.cells !== undefined ? { cells: b.cells as SheetCellJson[] } : {}),
      ...(b.restore === true ? { restore: true as const } : {}),
    },
  };
}

// Make a sheet (the route, and a new document's seed). Returns the stored sheet, or a refusal.
async function makeSheet(
  ctx: DocumentRouteContext,
  caller: SheetCaller,
  create: SheetCreateRequest,
  by: SheetPerson,
  checkTab = true,
): Promise<SheetJson | Response> {
  const { documentId } = caller;
  if (caller.scopeTab && create.tabId !== caller.scopeTab)
    return sheetRejected('tab_not_found', 404);
  if (checkTab && !(await getTab(ctx.env, documentId, create.tabId)))
    return sheetRejected('tab_not_found', 404);
  const id = create.id ?? makeSheetId();
  if (await readSheetHead(ctx.env, documentId, id)) return sheetRejected('sheet_exists', 409);
  const heads = await listSheetHeads(ctx.env, documentId, create.tabId);
  if (titleTaken(heads, create.title)) return sheetRejected('sheet_title_taken', 409);
  const totals = await documentSheetTotals(ctx.env, documentId);
  // A spreadsheet's sheets take the workbook's limits (spreadsheet.md "Limits"), a Plan Sheet its own.
  const spreadsheet = await isSpreadsheet(ctx.env, documentId);
  const limits = SheetLimits.of(spreadsheet);
  // The sheets whose table names a new one's must not take: a spreadsheet's all, a Plan Sheet's its tab's.
  const workbookHeads = async () => (spreadsheet ? listSheetHeads(ctx.env, documentId) : heads);
  if (totals.sheets >= limits.sheets) return sheetRejected('sheets_full', 413);
  const now = Date.now();
  if (create.copyOf) {
    const source = await readSheetHead(ctx.env, documentId, create.copyOf);
    if (!source || (caller.scopeTab && source.tabId !== caller.scopeTab)) return sheetNotFound();
    if (totals.cells + source.cellCount > limits.documentCells)
      return sheetRejected('sheets_full', 413);
    await reserveRows(source.cellCount * ROWS_PER_CELL);
    const grid = spreadsheet ? await newGridProblem(ctx, documentId, id, source.layout) : null;
    if (grid) return grid;
    await ctx.env.DOCUMENT_DB.batch(
      stampedBatch(
        ctx.env,
        documentId,
        by,
        now,
        copySheetStatements(
          ctx.env,
          documentId,
          create.copyOf,
          { id, tabId: create.tabId, title: create.title, by },
          now,
          spreadsheet,
          copiedTables(source.layout, await workbookHeads()),
        ),
      ),
    );
  } else {
    const sheet: SheetJson = {
      id,
      tabId: create.tabId,
      title: create.title,
      // A sheet carried in takes table names free of its workbook's (data-tools.md D451).
      layout: create.layout
        ? withFreeTableNames(
            create.layout,
            (await workbookHeads()).map((h) => h.layout),
          )
        : emptyLayout(),
      cells: create.cells ?? [],
      rev: 0,
      createdAt: now,
      updatedAt: now,
      updatedBy: by,
    };
    let check;
    try {
      check = validateSheetCreate(sheetFromJson(sheet), limits);
    } catch {
      return sheetRejected('write_invalid');
    }
    if (!check.ok)
      return sheetRejected(check.error, check.error === 'sheet_full' ? 413 : 400, check.at);
    if (totals.cells + sheet.cells.length > limits.documentCells)
      return sheetRejected('sheets_full', 413);
    const grid = spreadsheet ? await newGridProblem(ctx, documentId, id, sheet.layout) : null;
    if (grid) return grid;
    await ctx.env.DOCUMENT_DB.batch(
      stampedBatch(
        ctx.env,
        documentId,
        by,
        now,
        insertSheetStatements(ctx.env, documentId, sheet, now),
      ),
    );
  }
  const [stored] = await listSheets(ctx.env, documentId, { ids: [id] });
  relaySheet(ctx, documentId, {
    kind: 'sheets',
    sheetId: id,
    tabId: create.tabId,
    rev: stored!.rev,
    created: true,
  });
  console.info('[sheets] sheets.created', {
    documentId,
    copy: !!create.copyOf,
    agent: ctx.token !== null,
  });
  return stored!;
}

async function create(ctx: DocumentRouteContext, documentId: string): Promise<Response> {
  const caller = await sheetCaller(ctx, documentId, 'edit');
  if (caller instanceof Response) return caller;
  const read = readCreate(await readBody(ctx));
  if ('error' in read) return read.error;
  const kept = read.create.restore ? await keepRestored(ctx, caller, read.create) : null;
  if (kept) return json(kept);
  const made = await makeSheet(ctx, caller, read.create, await writer(ctx, caller.owner));
  if (made instanceof Response) return made;
  const body: SheetResponse = { sheet: made };
  return json(body, { status: 201 });
}

// A restore of a sheet still stored on its tab: kept, its waiting delete cancelled (sheet-store.md "Deleting a
// sheet"). Null when it is not stored there, and the restore makes it.
async function keepRestored(
  ctx: DocumentRouteContext,
  caller: SheetCaller,
  create: SheetCreateRequest,
): Promise<SheetResponse | null> {
  if (!create.id || (caller.scopeTab && create.tabId !== caller.scopeTab)) return null;
  const head = await readSheetHead(ctx.env, caller.documentId, create.id);
  if (!head || head.tabId !== create.tabId) return null;
  await ctx.env.DOCUMENT_DB.batch([sheetKeepStatement(ctx.env, caller.documentId, create.id)]);
  const [stored] = await listSheets(ctx.env, caller.documentId, { ids: [create.id] });
  console.info('[sheets] sheets.restored', { documentId: caller.documentId, kept: true });
  return stored ? { sheet: stored } : null;
}

async function remove(
  ctx: DocumentRouteContext,
  documentId: string,
  sheetId: string,
): Promise<Response> {
  const caller = await sheetCaller(ctx, documentId, 'edit');
  if (caller instanceof Response) return caller;
  const head = await readSheetHead(ctx.env, documentId, sheetId);
  if (!head || (caller.scopeTab && head.tabId !== caller.scopeTab)) return sheetNotFound();
  if (ctx.url.searchParams.get('whenUnreferenced') === 'true') {
    // Deleted with its element: now if nothing references it, else by the tab write that removes the last reference
    // (sheet-refs.ts), which needs no relay: nothing in the document shows it then.
    const results = await ctx.env.DOCUMENT_DB.batch(
      sheetDeleteWhenUnreferencedStatements(ctx.env, documentId, sheetId),
    );
    const deleted = ((results[1] as { results?: unknown[] } | undefined)?.results?.length ?? 0) > 0;
    if (!deleted) {
      console.info('[sheets] sheets.delete.deferred', { documentId });
      return noContent();
    }
  } else {
    if (await isTabLocked(ctx.env, documentId, head.tabId))
      return tabLockedResponse({ documentId, tabId: head.tabId }, 'sheet-delete');
    await ctx.env.DOCUMENT_DB.batch([deleteSheetStatement(ctx.env, documentId, sheetId)]);
  }
  relaySheet(ctx, documentId, {
    kind: 'sheets',
    sheetId,
    tabId: head.tabId,
    rev: head.rev + 1,
    deleted: true,
  });
  console.info('[sheets] sheets.deleted', { documentId, agent: ctx.token !== null });
  return noContent();
}

// The sheet routes, or null for a path that is not theirs.
export async function handleSheetRoutes(ctx: DocumentRouteContext): Promise<Response | null> {
  const { segments, request } = ctx;
  const documentId = segments[2]!;
  const method = request.method;
  // A spreadsheet's comment threads (docs/specs/029-sheets/review.md "Comments").
  if (segments[3] === 'sheet-threads' && segments.length === 4)
    return method === 'GET' ? listSheetThreads(ctx, documentId) : methodNotAllowed();
  if (segments[3] !== 'sheets') return null;
  if (segments.length === 4) {
    if (method === 'GET') return list(ctx, documentId);
    if (method === 'POST') return create(ctx, documentId);
    return methodNotAllowed();
  }
  const sheetId = segments[4]!;
  if (segments.length === 5)
    return method === 'DELETE' ? remove(ctx, documentId, sheetId) : methodNotAllowed();
  if (segments.length === 6 && segments[5] === 'changesets')
    return method === 'POST' ? submitSheetChangeset(ctx, documentId, sheetId) : methodNotAllowed();
  if (segments.length === 6 && segments[5] === 'file-threads')
    return method === 'POST' ? importSheetThreads(ctx, documentId, sheetId) : methodNotAllowed();
  if (segments.length === 6 && segments[5] === 'threads')
    return method === 'POST' ? writeSheetThread(ctx, documentId, sheetId) : methodNotAllowed();
  if (segments.length === 6 && segments[5] === 'writes')
    return method === 'POST' ? writeSheet(ctx, documentId, sheetId) : methodNotAllowed();
  if (segments.length === 6 && segments[5] === 'cells')
    return method === 'GET' ? sheetCells(ctx, documentId, sheetId) : methodNotAllowed();
  return null;
}

// A document create's seed sheets (an offline document's, a duplicate's), read before anything is written.
export function readSeedSheets(raw: unknown): SheetCreateRequest[] | Response {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > DOCUMENT_SHEETS_MAX)
    return sheetRejected('sheets_full', 413);
  const out: SheetCreateRequest[] = [];
  for (const entry of raw) {
    // A seed carries a whole sheet (an offline one, a duplicate's), up to its cap.
    const read = readCreate(entry, SHEET_CELLS_MAX);
    if ('error' in read) return read.error;
    out.push(read.create);
  }
  return out;
}

// Writes a new document's seed sheets. Their tab ids are the new document's (the client made them); no room is
// open yet, so the relay reaches nobody.
export async function seedSheets(
  ctx: DocumentRouteContext,
  documentId: string,
  owner: string,
  creates: SheetCreateRequest[],
): Promise<Response | null> {
  // The new document's own maker: its owner, and no team yet.
  const caller: SheetCaller = { documentId, owner, scopeTab: null, ownerId: owner, teamId: null };
  const by = await writer(ctx, owner);
  for (const c of creates) {
    const made = await makeSheet(ctx, caller, c, by, false);
    if (made instanceof Response) return made;
  }
  return null;
}
