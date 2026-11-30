// The sheet routes' shared parts (sheet-routes.ts, sheet-write-route.ts): who the caller is and which tab they are
// confined to, the refusals, the writer, and the room relay (docs/specs/029-sheets/sheet-store.md "Who may do
// what", "Live for everyone").
import type { SheetError, SheetsRoomOp, WorkbookError } from '@livedoc/api-schema';
import { SheetLimits, tablesForCopy, type SheetLayout, type SheetTable } from '@livedoc/sheets';
import { getDocumentMeta } from '../db';
import { isSpreadsheet } from '../db/workbook';
import { gridsWith, workbookGrids } from '../db/sheet-grids';
import { json } from '../responses';
import { relaySheets } from '../room-client';
import {
  deniedOnTab,
  gateEdit,
  gateParticipate,
  gateGrant,
  gateRead,
  missingDocument,
  requireOwner,
  type DocumentRouteContext,
  type RouteContext,
} from './context';
import { forbidden } from '../responses';

export type SheetCaller = {
  documentId: string;
  owner: string;
  // The one tab a tab-scoped grant reaches, or null for the whole document.
  scopeTab: string | null;
  // The document's owner and team, for a second gate on the same caller (sheetCallerEdits).
  ownerId: string;
  teamId: string | null;
};

// Whether a caller already admitted at participate also holds edit (docs/specs/013-workspace/share-roles.md): one
// more gate, on the document the first one read, asked only for a write that changes a Sheet's shape.
export function sheetCallerEdits(ctx: RouteContext, caller: SheetCaller): Promise<boolean> {
  return gateEdit(
    ctx,
    caller.documentId,
    caller.ownerId,
    caller.teamId,
    caller.scopeTab ?? undefined,
  );
}

// A relay larger than this asks clients to fetch the sheet instead (docs/specs/029-sheets/sheet-store.md,
// D5).
const SHEET_RELAY_BYTES_MAX = 262_144;
export const SHEET_WRITE_RETRIES = 3;

const GATES = { read: gateRead, participate: gateParticipate, edit: gateEdit } as const;

export function sheetRejected(
  error: SheetError,
  status = 400,
  at?: string,
  // What a refusing validation rule allows (value_invalid), for agents and other clients to say.
  line?: string,
): Response {
  console.info('[sheets] sheets.rejected', { error, ...(at ? { at } : {}) });
  return json({ error, ...(at ? { at } : {}), ...(line ? { line } : {}) }, { status });
}

// A refusal of a workbook door (docs/specs/029-sheets/sheet-store.md "Changing the workbook"), by its name.
export function workbookRefused(error: WorkbookError | SheetError, status: number): Response {
  console.info('[workbook] refused', { error });
  return json({ error }, { status });
}

// A new sheet of a spreadsheet against the workbook's rows and grid cells over every sheet (spreadsheet.md "Limits").
export async function newGridProblem(
  ctx: DocumentRouteContext,
  documentId: string,
  id: string,
  layout: SheetLayout,
): Promise<Response | null> {
  const grids = gridsWith(await workbookGrids(ctx.env, documentId), {
    id,
    rows: layout.rows.length,
    cols: layout.cols.length,
  });
  const refusal = SheetLimits.workbookRefusal(SheetLimits.spreadsheet, grids);
  if (!refusal) return null;
  console.info('[workbook] refused', { error: refusal });
  return sheetRejected(refusal, 413);
}

/** A copied sheet's tables renamed free of its workbook's (data-tools.md D451); undefined when it holds none. */
export function copiedTables(
  layout: SheetLayout,
  workbook: readonly { layout: SheetLayout }[],
): SheetTable[] | undefined {
  return layout.tables?.length
    ? tablesForCopy(
        layout.tables,
        workbook.map((h) => h.layout),
      )
    : undefined;
}

export const sheetNotFound = () => sheetRejected('sheet_not_found', 404);

export const sheetBusy = () => {
  console.warn('[sheets] sheets.write.busy');
  return sheetRejected('sheet_busy', 409);
};

// The caller and their reach: the whole document, or (a tab-scoped grant) the sheets of one tab, which the request
// names as `?tabId=`.
export async function sheetCaller(
  ctx: RouteContext,
  documentId: string,
  level: 'read' | 'participate' | 'edit',
): Promise<SheetCaller | Response> {
  const owner = requireOwner(ctx);
  if (owner instanceof Response) return owner;
  const doc = await getDocumentMeta(ctx.env, documentId);
  if (!doc) return missingDocument(ctx, documentId);
  const gate = GATES[level];
  if (await gate(ctx, documentId, doc.ownerId, doc.teamId))
    return { documentId, owner, scopeTab: null, ownerId: doc.ownerId, teamId: doc.teamId };
  const tabId = ctx.url.searchParams.get('tabId');
  if (!tabId) {
    const grant = await gateGrant(ctx, documentId, doc.ownerId, doc.teamId);
    return grant && grant.tabScope === null ? forbidden() : deniedOnTab(ctx, doc);
  }
  if (!(await gate(ctx, documentId, doc.ownerId, doc.teamId, tabId))) return deniedOnTab(ctx, doc);
  return { documentId, owner, scopeTab: tabId, ownerId: doc.ownerId, teamId: doc.teamId };
}

// An op as relayed: one too large to relay asks clients to fetch the sheet (D5).
function relayable(op: SheetsRoomOp): SheetsRoomOp {
  return JSON.stringify(op).length > SHEET_RELAY_BYTES_MAX
    ? {
        kind: 'sheets',
        sheetId: op.sheetId,
        tabId: op.tabId,
        rev: op.rev,
        refetch: true,
        ...(op.wid ? { wid: op.wid } : {}),
      }
    : op;
}

export function relaySheet(ctx: RouteContext, documentId: string, op: SheetsRoomOp): void {
  ctx.waitUntil?.(relaySheets(ctx.env, documentId, relayable(op)));
}

// Several writes of one sheet relayed one after another, so the room sequences them in their order (a sheet
// changeset's, docs/specs/024-agents/agent-changesets.md "A sheet's changesets").
export function relaySheetsInOrder(
  ctx: RouteContext,
  documentId: string,
  ops: readonly SheetsRoomOp[],
): void {
  ctx.waitUntil?.(
    ops.reduce<Promise<void>>(
      (sent, op) => sent.then(() => relaySheets(ctx.env, documentId, relayable(op))),
      Promise.resolve(),
    ),
  );
}

// An Editor of a spreadsheet, on no tab-scoped link (sheet-store.md "The history's api"): the caller, or the refusal.
export async function historyEditor(
  ctx: DocumentRouteContext,
  documentId: string,
): Promise<SheetCaller | Response> {
  const caller = await sheetCaller(ctx, documentId, 'edit');
  if (caller instanceof Response) return caller;
  if (caller.scopeTab) return forbidden();
  if (!(await isSpreadsheet(ctx.env, documentId)))
    return workbookRefused('workbook_not_found', 404);
  return caller;
}
