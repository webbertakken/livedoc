// POST /api/documents/<id>/workbook/versions/<versionId>: a version restored (docs/specs/029-sheets/sheet-store.md
// "Restoring a version"). One batch, one transaction: a version of now (what Undo restores), the restorer's write
// putting back what changed since the version's mark (restore.ts), its sheets' tabs put back and the sheets added since
// removed (kept, as any deleted sheet), then a version of the result, restored from the chosen one. Every open editor
// reads the sheets it changed again. Refused while a protection the restorer is not admitted by holds (D551).
import type {
  SheetVersionError,
  SheetVersionRestoreDto,
  WorkbookRoomOp,
} from '@livedoc/api-schema';
import type { Tab } from '@livedoc/document';
import { Protection } from '@livedoc/sheets';
import {
  deleteShareLinksForTab,
  getDocument,
  listSheetHeads,
  sheetTabsNamedStatement,
  tabRowDeleteStatements,
  tabWriteStatements,
} from '../db';
import { sheetKeepStatement, sheetSettleStatements } from '../db/sheet-refs';
import { documentTabOrder, readWorkbook, tabOrderStatements } from '../db/workbook';
import { json } from '../responses';
import { relayDocumentMeta, relaySheetVersions, relayWorkbook } from '../room-client';
import { readVersionMark, type VersionShapeSheet } from '../sheet-history/read';
import {
  cardsDocumentAt,
  restoredTabOrder,
  versionRestoreStatements,
} from '../sheet-history/restore';
import { historyStamp, takeVersionStatements } from '../sheet-history/stamp';
import { maintainSheetHistory } from '../sheet-history/trim';
import { readVersionRecord } from '../sheet-history/versions';
import type { DocumentRouteContext } from './context';
import { writer } from './item-route-kit';
import { mayNameCardsDocument } from './cards-document-gate';
import { protectionCallerOf } from './sheet-protection';
import { relaySheet, type SheetCaller } from './sheet-route-kit';
import { settleRemovedTab } from './tab-removal';
import { lockedTabIds } from '../db';
import { tabLockedResponse } from '../tab-lock';
import { versionDto } from './workbook-version-dto';

const refused = (error: SheetVersionError, status: number) => {
  console.info('[sheet-history] refused', { error });
  return json({ error }, { status });
};

// The sheets a restore's write changed: those with a record between the version before it and the one after it.
async function changedSheets(
  ctx: DocumentRouteContext,
  documentId: string,
  from: number,
  to: number,
): Promise<{ sheets: Set<string>; workbook: boolean }> {
  const rows = await ctx.env.DOCUMENT_DB.prepare(
    `SELECT sheet_id FROM sheet_history_cells WHERE document_id = ? AND seq > ? AND seq < ?
     UNION SELECT sheet_id FROM sheet_history_sheets WHERE document_id = ? AND seq > ? AND seq < ?
     UNION SELECT sheet_id FROM sheet_history_axes WHERE document_id = ? AND seq > ? AND seq < ?
     UNION SELECT '' FROM sheet_history_workbook WHERE document_id = ? AND seq > ? AND seq < ?`,
  )
    .bind(...[0, 1, 2, 3].flatMap(() => [documentId, from, to]))
    .all<{ sheet_id: string }>();
  const ids = rows.results.map((r) => r.sheet_id);
  return { sheets: new Set(ids.filter(Boolean)), workbook: ids.includes('') };
}

// The version's cards' document comes back only for a restorer who may open it (plan-links.md "Who names the cards'
// document"); for anyone else the one named now stays.
async function cardsDocumentKept(
  ctx: DocumentRouteContext,
  documentId: string,
  mark: number,
): Promise<{ cardsDocument?: string | null }> {
  const then = await cardsDocumentAt(ctx.env, documentId, mark);
  if (!then) return {};
  const now = (await readWorkbook(ctx.env, documentId))?.settings.cardsDocument ?? null;
  return then === now || (await mayNameCardsDocument(ctx, then)) ? {} : { cardsDocument: now };
}

export async function restoreVersion(
  ctx: DocumentRouteContext,
  caller: SheetCaller,
  versionId: string,
): Promise<Response> {
  const started = Date.now();
  const { env } = ctx;
  const { documentId } = caller;
  const mark = await readVersionMark(env, documentId, versionId);
  if (!mark) return refused('version_not_found', 404);
  const shape = JSON.parse(mark.shape) as VersionShapeSheet[];
  const [heads, order] = await Promise.all([
    listSheetHeads(env, documentId),
    documentTabOrder(env, documentId),
  ]);
  const onTab = new Set(order);
  const live = heads.filter((h) => onTab.has(h.tabId));
  // A protection anywhere in the workbook the restorer is not admitted by refuses the whole restore (D551).
  const who = await protectionCallerOf(ctx, caller, caller.owner);
  if (live.some((h) => (h.layout.protections ?? []).some((p) => !Protection.admits(p, who))))
    return refused('restore_protected', 409);
  // Nor does a restore write over a locked tab (docs/specs/006-document/locked-tabs.md).
  const locked = await lockedTabIds(env, documentId);
  const held = live.find((h) => locked.has(h.tabId));
  if (held) return tabLockedResponse({ documentId, tabId: held.tabId }, 'restore');
  const stored = new Map(heads.map((h) => [h.id, h]));
  // The version's sheets still stored, in its order: a sheet deleted for good since is left out.
  const kept = shape.filter((s) => stored.has(s.id)).map((s) => stored.get(s.id)!);
  if (kept.length === 0) return refused('version_gone', 409);
  const keptIds = new Set(kept.map((h) => h.id));
  const readded = kept.filter((h) => !onTab.has(h.tabId));
  const removed = live.filter((h) => !keptIds.has(h.id));
  const titleOf = new Map(shape.map((s) => [s.id, s.title]));

  const now = Date.now();
  const by = await writer(ctx, caller.owner);
  const beforeId = crypto.randomUUID();
  const afterId = crypto.randomUUID();
  // The links scoped to a tab going die before it, as a deleted sheet's do (tab-removal.ts).
  const revoked = await Promise.all(
    removed.map((h) => deleteShareLinksForTab(env, documentId, h.tabId)),
  );
  const before = historyStamp(env, documentId, null, now);
  const write = historyStamp(env, documentId, by, now);
  const after = historyStamp(env, documentId, null, now);
  const removals = removed.map((h) => tabRowDeleteStatements(env, documentId, h.tabId));
  const finalOrder = restoredTabOrder(
    order,
    new Set(removed.map((h) => h.tabId)),
    kept.map((h) => h.tabId),
  );
  const cardsKept = await cardsDocumentKept(ctx, documentId, mark.seq);
  const statements = [
    ...before.start,
    ...takeVersionStatements(env, documentId, {
      id: beforeId,
      kind: 'automatic',
      name: null,
      at: now,
      by: null,
      restoredFrom: null,
    }),
    ...before.end,
    ...write.start,
  ];
  const removalAt: number[] = [];
  for (const r of removals) {
    removalAt.push(statements.length);
    statements.push(...r);
  }
  for (const h of readded) {
    const tab: Tab = { id: h.tabId, name: titleOf.get(h.id)!, kind: 'sheet', elements: [] };
    statements.push(
      ...tabWriteStatements(env, documentId, tab, order.length, { advance: true }, now),
      sheetKeepStatement(env, documentId, h.id),
    );
  }
  statements.push(
    ...versionRestoreStatements(env, {
      documentId,
      mark: mark.seq,
      sheetIds: [...keptIds],
      nonce: crypto.randomUUID(),
      now,
      by,
      ...cardsKept,
    }),
    sheetTabsNamedStatement(
      env,
      documentId,
      kept.map((h) => h.tabId),
      now,
    ),
    ...tabOrderStatements(env, documentId, finalOrder),
    ...sheetSettleStatements(env, documentId, now),
    ...write.end,
    ...after.start,
    ...takeVersionStatements(env, documentId, {
      id: afterId,
      kind: 'automatic',
      name: null,
      at: now,
      by,
      restoredFrom: versionId,
    }),
    ...after.end,
  );
  const results = await env.DOCUMENT_DB.batch(statements);

  const [beforeVersion, afterVersion] = await Promise.all([
    readVersionRecord(env, documentId, beforeId),
    readVersionRecord(env, documentId, afterId),
  ]);
  if (!beforeVersion || !afterVersion) {
    console.error('[sheet-history] restore.unversioned', { documentId });
    return refused('version_not_found', 404);
  }
  ctx.waitUntil?.(maintainSheetHistory(env, documentId, now));
  removed.forEach((h, i) => {
    const data = (results[removalAt[i]!]?.results?.[0] as { data?: string | null } | undefined)
      ?.data;
    ctx.waitUntil?.(settleRemovedTab(ctx, documentId, h.tabId, data ?? null, revoked[i]!));
  });
  const changed = await changedSheets(ctx, documentId, beforeVersion.seq, afterVersion.seq);
  await relayRestore(ctx, documentId, { readded, removed, changed });

  console.info(
    `[sheet-history] restored document=${documentId} sheets=${changed.sheets.size} readded=${readded.length} removed=${removed.length} ms=${Date.now() - started}`,
  );
  const body: SheetVersionRestoreDto = {
    version: versionDto(afterVersion),
    before: versionDto(beforeVersion),
  };
  return json(body);
}

// The tabs as they now stand first, so a client that learns of a sheet already holds its tab; then each sheet put
// back, removed or changed, which every open editor reads again; then the workbook's settings.
async function relayRestore(
  ctx: DocumentRouteContext,
  documentId: string,
  restored: {
    readonly readded: readonly { id: string; tabId: string }[];
    readonly removed: readonly { id: string; tabId: string; rev: number }[];
    readonly changed: { sheets: Set<string>; workbook: boolean };
  },
): Promise<void> {
  const { env } = ctx;
  ctx.waitUntil?.(relaySheetVersions(env, documentId));
  const document = await getDocument(env, documentId);
  if (document) await relayDocumentMeta(env, documentId, document.name, document.tabs);
  const heads = new Map((await listSheetHeads(env, documentId)).map((h) => [h.id, h]));
  const readdedIds = new Set(restored.readded.map((h) => h.id));
  for (const h of restored.readded)
    relaySheet(ctx, documentId, {
      kind: 'sheets',
      sheetId: h.id,
      tabId: h.tabId,
      rev: heads.get(h.id)!.rev,
      created: true,
    });
  for (const h of restored.removed)
    relaySheet(ctx, documentId, {
      kind: 'sheets',
      sheetId: h.id,
      tabId: h.tabId,
      rev: h.rev,
      deleted: true,
    });
  for (const id of restored.changed.sheets) {
    const head = heads.get(id);
    if (!head || readdedIds.has(id) || restored.removed.some((h) => h.id === id)) continue;
    relaySheet(ctx, documentId, {
      kind: 'sheets',
      sheetId: id,
      tabId: head.tabId,
      rev: head.rev,
      refetch: true,
    });
  }
  if (!restored.changed.workbook) return;
  const [workbook, rev] = await Promise.all([
    readWorkbook(env, documentId),
    env.DOCUMENT_DB.prepare('SELECT rev FROM workbook WHERE document_id = ?')
      .bind(documentId)
      .first<{ rev: number }>(),
  ]);
  if (!workbook || !rev) return;
  const op: WorkbookRoomOp = { kind: 'workbook', workbook, rev: rev.rev };
  ctx.waitUntil?.(relayWorkbook(env, documentId, op));
}
