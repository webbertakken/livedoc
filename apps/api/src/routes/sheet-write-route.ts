// One write to a sheet (docs/specs/029-sheets/sheet-store.md "Changing a sheet",
// docs/specs/029-sheets/sheet-store.md "Data
// and persistence"): validated by the engine, applied by the engine to what the write needs (the layout, and the
// formulas a deletion shrinks), stored in one batch guarded by the sheet's rev (retried on a lost race), answered
// with the stored state of every cell it touched, and relayed in order.

import {
  isParticipantTableWrite,
  PROTECTION_SYSTEM,
  protectionRefusal,
  type ProtectionCaller,
} from '@livedoc/sheets';
import { protectedRefusal, protectionCallerOf } from './sheet-protection';
import type { SheetWriteRequest, SheetWriteResponse } from '@livedoc/api-schema';
import {
  SheetLimits,
  applySheetWrite,
  cellKey,
  cellsFromJson,
  shrinkReadersOf,
  shrinkLayoutSourcesOf,
  validateWrite,
  valuesOnly,
  writesFormats,
  CellMap,
  type Sheet,
  type SheetPerson,
  type SheetWrite,
} from '@livedoc/sheets';
import {
  axisDeleteStatement,
  cellWriteStatements,
  headWriteStatement,
  listSheetHeads,
  readCells,
  readFormulaCells,
  readSheetHead,
  cellShareStatements,
  recountStatement,
  documentSavedStatement,
  type SheetHead,
} from '../db';
import { isTabLocked } from '../db/locked-tabs';
import { tabLockedResponse } from '../tab-lock';
import { sheetTabRenameStatement } from '../db/tabs';
import { isSpreadsheet } from '../db/workbook';
import { forbidden, json } from '../responses';
import { relaySheetVersions, relayTabRename } from '../room-client';
import { axisWriteStatements } from '../db/sheet-axes';
import { readCellWriteHead } from '../db/sheet-cell-head';
import { shrinkFunctionsReading } from './workbook-functions-route';
import { tabLookProblem } from './workbook-shown-sheets';
import { capsProblem, deletes, gridProblem, titleProblem } from './sheet-write-checks';
import { readBody, type DocumentRouteContext } from './context';
import { writer } from './item-route-kit';
import { historyStamp, versionTakenIn } from '../sheet-history/stamp';
import { historyCutStatements, maintainSheetHistory } from '../sheet-history/trim';
import { deletionTooLarge } from '../sheet-history/too-large';
import {
  SHEET_WRITE_RETRIES,
  relaySheet,
  sheetBusy,
  sheetCaller,
  sheetCallerEdits,
  sheetNotFound,
  sheetRejected,
} from './sheet-route-kit';

function readWrite(raw: unknown): SheetWriteRequest | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const b = raw as Record<string, unknown>;
  if (typeof b.write !== 'object' || b.write === null) return null;
  // A layout write's changes are a list, as everything after reads them.
  const w = b.write as { kind?: unknown; changes?: unknown };
  if (w.kind === 'layout' && !Array.isArray(w.changes)) return null;
  if (b.wid !== undefined && (typeof b.wid !== 'string' || b.wid.length > 64)) return null;
  return {
    write: b.write as SheetWrite,
    ...(typeof b.wid === 'string' ? { wid: b.wid } : {}),
    ...(b.undo === true ? { undo: true } : {}),
    ...(b.unchecked === true ? { unchecked: true } : {}),
  };
}

// Rows or columns deleted from `head` shrink the ranges into it held by the tab's other sheets, as its own formulas'
// ranges shrink (docs/specs/029-sheets/formulas.md "Other sheets"): each reading sheet's formula cells read once, its
// rewrites stored and relayed as a write of its own. Linear in the tab's formula references; the tab's sheets are read
// side by side.
export async function shrinkReaders(
  ctx: DocumentRouteContext,
  documentId: string,
  head: SheetHead,
  changes: Extract<SheetWrite, { kind: 'layout' }>['changes'],
  by: SheetPerson,
  // The tab whose sheets read one another, or undefined for a spreadsheet's whole workbook.
  scope: string | undefined,
): Promise<void> {
  // A spreadsheet's named functions read any of its sheets (formulas.md "Named functions").
  if (scope === undefined)
    await shrinkFunctionsReading(ctx, documentId, head.id, head.layout, changes, by);
  const heads = await listSheetHeads(ctx.env, documentId, scope);
  await Promise.all(
    heads
      .filter((h) => h.id !== head.id)
      .map(async (h) => {
        const cells = cellsFromJson(await readFormulaCells(ctx.env, documentId, h.id));
        const rewrites = shrinkReadersOf(head.id, head.layout, changes, cells);
        // A Dropdown from a Range and a pivot table reading the sheet shrink with it (data-validation.md "Rules",
        // pivot-tables.md "The model").
        const rules = shrinkLayoutSourcesOf(head.id, head.layout, changes, h.layout);
        if (rewrites.length === 0 && rules.length === 0) return;
        const write: SheetWrite = rules.length
          ? { kind: 'layout', changes: rules, ...(rewrites.length ? { cells: rewrites } : {}) }
          : { kind: 'cells', cells: rewrites };
        const res = await storeSheetWrite(
          ctx,
          documentId,
          h.id,
          { write, unchecked: true },
          by,
          null,
          // A deletion's rewrites elsewhere are the room's own, never a person's (D347).
          PROTECTION_SYSTEM,
        );
        if (res.ok)
          console.info('[sheets] sheets.readers.shrunk', {
            cells: rewrites.length,
            rules: rules.length,
          });
        else console.warn('[sheets] sheets.readers.shrink_failed', { status: res.status });
      }),
  );
}

export async function writeSheet(
  ctx: DocumentRouteContext,
  documentId: string,
  sheetId: string,
): Promise<Response> {
  // A Participant writes cells; rows, columns and the title are the Sheet's shape, an Editor's
  // (docs/specs/013-workspace/share-roles.md "What a Participant changes").
  const caller = await sheetCaller(ctx, documentId, 'participate');
  if (caller instanceof Response) return caller;
  const read = readWrite(await readBody(ctx));
  if (!read) return sheetRejected('write_invalid');
  let edits: boolean | undefined;
  const callerEdits = async () => (edits ??= await sheetCallerEdits(ctx, caller));
  // But a table's growth by the value typed below it, judged once the sheet is read (data-tools.md D448).
  const growthOnly = read.write.kind !== 'cells' && !(await callerEdits());
  if (growthOnly && read.write.kind !== 'layout') return forbidden();
  // And a cell's value, never its format (docs/specs/029-sheets/sheet.md "Who may do what"): a Participant's
  // write lands as its values, and one of formats alone is refused. Only a write carrying formats asks the gate.
  let body = read;
  if (writesFormats(read.write) && !(await callerEdits())) {
    const values = valuesOnly(read.write);
    if (!values) return forbidden();
    body = { ...read, write: values };
  }
  const by = await writer(ctx, caller.owner);
  // Who the caller is to the sheet's protections is asked only of a sheet that holds any.
  const who = () => protectionCallerOf(ctx, caller, caller.owner);
  return storeSheetWrite(ctx, documentId, sheetId, body, by, caller.scopeTab ?? null, who, {
    growthOnly,
  });
}

// A checked write stored (docs/specs/029-sheets/sheet-store.md "Changing a sheet"): validated and applied by the engine,
// capped, stored in one batch guarded by the sheet's rev (retried on a lost race), answered with the cells it touched
// and relayed. The sheet route's, after its gates, and a form's response row's (forms/sheet-response.ts).
export async function storeSheetWrite(
  ctx: DocumentRouteContext,
  documentId: string,
  sheetId: string,
  body: SheetWriteRequest,
  by: SheetPerson,
  scopeTab: string | null,
  // Who writes, to the sheet's protections (data-tools.md "Protected ranges"); a function is asked only of a sheet
  // holding protections, so a write to any other costs no gate.
  caller: ProtectionCaller | (() => Promise<ProtectionCaller>),
  // A Participant's layout write: only a table's growth by its own value, or that growth undone (D448).
  opts: { growthOnly?: boolean } = {},
): Promise<Response> {
  const write = body.write;
  for (let attempt = 0; attempt < SHEET_WRITE_RETRIES; attempt++) {
    // A cell write reads only the rows it needs of the order (db/sheet-cell-head.ts); the rest read it whole.
    const head =
      write.kind === 'cells'
        ? await readCellWriteHead(ctx.env, documentId, sheetId, write)
        : await readSheetHead(ctx.env, documentId, sheetId);
    if (!head || (scopeTab && head.tabId !== scopeTab)) return sheetNotFound();
    // A locked tab's cells change for nobody (docs/specs/006-document/locked-tabs.md): a title names the tab, which a
    // lock leaves, and the room's own writes (a response's row, a formula following another sheet) are no person's.
    if (
      write.kind !== 'title' &&
      caller !== PROTECTION_SYSTEM &&
      (await isTabLocked(ctx.env, documentId, head.tabId))
    )
      return tabLockedResponse({ documentId, tabId: head.tabId }, 'sheet-write');
    if (opts.growthOnly) {
      let grows: boolean;
      try {
        grows = isParticipantTableWrite(head.layout, write, !!body.undo);
      } catch {
        return sheetRejected('write_invalid');
      }
      if (!grows) {
        console.warn('[sheets] sheet.table_growth.refused', { sheetId, undo: !!body.undo });
        return forbidden();
      }
    }
    // A spreadsheet's sheets are one workbook: their titles are its tabs' names, unique in it, and their formulas read
    // across it (docs/specs/029-sheets/spreadsheet.md "The workbook shape"); a Plan Sheet's are its tab's.
    const spreadsheet = await isSpreadsheet(ctx.env, documentId);
    const scope = spreadsheet ? undefined : head.tabId;
    const limits = SheetLimits.of(spreadsheet);
    const look = await tabLookProblem(ctx, documentId, sheetId, write, spreadsheet);
    if (look) return look;
    // A protection the caller is not admitted by refuses the whole write; the grid's hatching never decides (D347).
    if (head.layout.protections?.length) {
      const who = typeof caller === 'function' ? await caller() : caller;
      let refused;
      try {
        refused = protectionRefusal(head.layout, write, who);
      } catch {
        return sheetRejected('write_invalid');
      }
      if (refused) return protectedRefusal(refused, documentId);
    }
    if (write.kind === 'title') {
      const titled = await titleProblem(ctx, documentId, sheetId, write.title, spreadsheet, scope);
      if (titled) return titled;
    }
    // The light sheet the engine applies to: the layout, and the formulas when rows or columns go.
    const light: Sheet = {
      ...head,
      cells: deletes(write)
        ? cellsFromJson(await readFormulaCells(ctx.env, documentId, sheetId))
        : new CellMap(),
    };
    let landed;
    try {
      // Validation rules are checked unless the write is an undo or one stored as it is (data-validation.md).
      const check = validateWrite(light, write, {
        checkRules: !body.undo && !body.unchecked,
        limits,
      });
      if (!check.ok)
        return sheetRejected(
          check.error,
          check.error === 'sheet_too_large' ? 413 : 400,
          check.at,
          check.line,
        );
      landed = applySheetWrite(
        light,
        write.kind === 'title' ? { ...write, title: write.title.trim() } : write,
        {
          now: Date.now(),
          by,
        },
      );
    } catch {
      return sheetRejected('write_invalid');
    }
    const applied = landed.applied;
    const cells = applied.kind === 'title' ? [] : (applied.cells ?? []);
    const caps = await capsProblem(ctx, documentId, head, cells, limits);
    if (caps) return caps;
    const grid = spreadsheet
      ? await gridProblem(ctx, documentId, head, landed.sheet, limits)
      : null;
    if (grid) return grid;
    const now = Date.now();
    const nextRev = head.rev + 1;
    const nonce = crypto.randomUUID();
    // The history's current write (docs/specs/029-sheets/sheet-store.md "History"): first and last in the batch.
    const stamp = historyStamp(ctx.env, documentId, by, now);
    // A deletion too large to keep cuts the history before it (D548).
    const cut =
      spreadsheet && (await deletionTooLarge(ctx.env, documentId, head, write))
        ? historyCutStatements(ctx.env, documentId, now)
        : null;
    const statements = [
      ...(cut?.before ?? []),
      ...stamp.start,
      headWriteStatement(ctx.env, documentId, sheetId, head.rev, nonce, now, by, {
        ...(applied.kind === 'layout' && landed.sheet.layout !== head.layout
          ? { layout: landed.sheet.layout }
          : {}),
        ...(applied.kind === 'title' ? { title: landed.sheet.title } : {}),
      }),
    ];
    // The order, in the chunks it changed (db/sheet-axes.ts).
    if (applied.kind === 'layout' && landed.sheet.layout !== head.layout)
      statements.push(
        ...axisWriteStatements(ctx.env, documentId, sheetId, head.axes, landed.sheet.layout, nonce),
      );
    if (applied.kind === 'layout')
      for (const ch of applied.changes)
        if (ch.k === 'deleteRows' || ch.k === 'deleteCols')
          statements.push(
            axisDeleteStatement(
              ctx.env,
              documentId,
              sheetId,
              nonce,
              ch.k === 'deleteRows' ? 'r' : 'c',
              ch.ids,
            ),
          );
    // The counts move by the named cells' share; a deletion's cells go unnamed, so it counts the sheet again.
    const share = deletes(write)
      ? null
      : cellShareStatements(
          ctx.env,
          documentId,
          sheetId,
          cells.map((ch) => cellKey(ch.r, ch.c)),
        );
    if (share) statements.push(share.before);
    statements.push(...cellWriteStatements(ctx.env, documentId, sheetId, nonce, cells));
    statements.push(share ? share.after : recountStatement(ctx.env, documentId, sheetId));
    statements.push(documentSavedStatement(ctx.env, documentId, sheetId, nonce, now));
    // A spreadsheet's sheet tab is named as its sheet, in the same batch, only when the sheet's write landed (its nonce).
    if (spreadsheet && applied.kind === 'title')
      statements.push(
        sheetTabRenameStatement(
          ctx.env,
          { tabId: head.tabId, name: landed.sheet.title, at: now },
          { documentId, sheetId, nonce },
        ),
      );
    statements.push(...(cut?.after ?? []), ...stamp.end);
    const results = await ctx.env.DOCUMENT_DB.batch(statements);
    const raised = (results[(cut?.before.length ?? 0) + stamp.start.length]?.results ?? []) as {
      rev: number;
    }[];
    if (raised.length === 0) {
      console.info('[sheets] sheets.write.retry', { attempt });
      continue;
    }
    if (versionTakenIn(results)) {
      ctx.waitUntil?.(maintainSheetHistory(ctx.env, documentId, now));
      ctx.waitUntil?.(relaySheetVersions(ctx.env, documentId));
    }
    const keys = cells.map((ch) => cellKey(ch.r, ch.c));
    const answer: SheetWriteResponse = {
      applied,
      rev: nextRev,
      cells: await readCells(ctx.env, documentId, sheetId, keys),
    };
    relaySheet(ctx, documentId, {
      kind: 'sheets',
      sheetId,
      tabId: head.tabId,
      rev: nextRev,
      applied,
      at: now,
      by,
      ...(body.wid ? { wid: body.wid } : {}),
    });
    if (spreadsheet && applied.kind === 'title')
      await relayTabRename(ctx.env, documentId, head.tabId, landed.sheet.title);
    if (applied.kind === 'layout' && deletes(write))
      await shrinkReaders(ctx, documentId, head, applied.changes, by, scope);
    return json(answer);
  }
  return sheetBusy();
}
