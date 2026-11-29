// A document's run of the Sheets migration inside its room (docs/specs/029-sheets/migration.md "The run"): planned
// again from what the room holds now, converted (`convertSheetMigration`), and carried out in one transaction that
// keeps the way back first (sheet-migration-backup.ts) and reads back what it wrote before it lands ("Its checks").
// A split is asked twice (sheet-migration-split-room.ts). A document already a spreadsheet, or with nothing to move,
// answers `none`: the run is idempotent.
import { historyRecordingStatement, historyResetStatements } from '../sheet-history/stamp';
import {
  convertSheetMigration,
  planSheetMigration,
  type ConvertedSheet,
  type MovingSheetMigrationPlan,
  type SheetMigrationCounts,
} from '@livedoc/sheets';
import { axisWriteStatements, layoutWithoutAxes } from '../db/sheet-axes';
import { sheetSettleStatements } from '../db/sheet-refs';
import { styleCellsStatements } from '../db/sheet-styles';
import { listSheetHeads, tabBodiesInOrder, type SheetHead } from '../db';
import { tabRowDeleteStatements, tabWriteStatements } from '../db/tabs';
import { insertWorkbookStatement, isSpreadsheet, tabOrderStatements } from '../db/workbook';
import type { DocumentDb } from '../document-room/document-db';
import type { RoomEdits } from '../document-room/room-edits';
import type { DocumentEnv } from '../types';
import { backupStatements } from './sheet-migration-backup';
import { checkedRun, SheetMigrationCheckError } from './sheet-migration-check';
import { readMigrationInput } from './sheet-migration-dry';
import {
  ALL_TABLES,
  cellsDigestIn,
  chartsRead,
  RUN_TABS_MAX,
  sheetBodies,
  type Run,
} from './sheet-migration-reads';
import {
  landSplit,
  splitSeed,
  type SheetSplitSeed,
  type SplitLanded,
  type SplitSpreadsheet,
} from './sheet-migration-split-room';

export type { SheetSplitSeed, SplitSpreadsheet } from './sheet-migration-split-room';

/** A run's outcome: nothing to move, migrated (with what moved), or failed by name with nothing written. */
export type SheetMigrationRun =
  | { readonly outcome: 'none' }
  | {
      readonly outcome: 'migrated';
      readonly kind: 'in-place';
      readonly counts: SheetMigrationCounts;
      // Tabs that went: their tab-scoped links are the sweep's to revoke.
      readonly tabsRemoved: readonly string[];
    }
  | { readonly outcome: 'split'; readonly seed: SheetSplitSeed }
  | SplitLanded;

/**
 * How long a room has had no write from outside before a run carries out its plan (D538): a person at work writes
 * within a minute or two (the production dry run's one room written to wrote over three straight minutes), while the
 * hourly retry still finds nearly every document quiet. Safe from about 5 to 60 minutes.
 */
export const SHEET_RUN_QUIET_MS = 10 * 60_000;

/** A room's answer: its outcome and the room's own Durable Object id. */
export type SheetRoomRun = SheetMigrationRun & { readonly room: string };

function sheetStatements(
  env: DocumentEnv,
  documentId: string,
  sheet: ConvertedSheet,
  head: SheetHead,
  now: number,
): D1PreparedStatement[] {
  return [
    env.DOCUMENT_DB.prepare(
      `UPDATE sheets SET tab_id = ?, title = ?, layout = ?, rev = rev + 1, updated_at = ?, unreferenced_since = NULL
        WHERE document_id = ? AND id = ?`,
    ).bind(
      sheet.tabId,
      sheet.title,
      layoutWithoutAxes(sheet.layout),
      now,
      documentId,
      sheet.sheetId,
    ),
    ...(sheet.colsDropped.length
      ? axisWriteStatements(env, documentId, sheet.sheetId, head.axes, sheet.layout)
      : []),
  ];
}

// The document's shape once run in place: a workbook, every tab a sheet tab with no elements holding its one sheet.
function shapeProblem(env: DocumentEnv, run: Run, documentId: string): string | null {
  const row = run(
    env.DOCUMENT_DB.prepare(
      `SELECT (SELECT COUNT(*) FROM workbook WHERE document_id = ?1) AS workbooks,
              (SELECT COUNT(*) FROM document_tabs dt JOIN tabs t ON t.id = dt.tab_id
                WHERE dt.document_id = ?1
                  AND (t.kind IS NOT 'sheet' OR json_array_length(t.data, '$.elements') > 0
                       OR (SELECT COUNT(*) FROM sheets s WHERE s.document_id = ?1 AND s.tab_id = t.id) <> 1))
                AS strays,
              (SELECT COUNT(*) FROM sheets s JOIN document_tabs dt ON dt.tab_id = s.tab_id AND dt.document_id = ?1
                WHERE s.document_id = ?1
                  AND (json_extract(s.layout, '$.cardTables') IS NOT NULL
                       OR json_extract(s.layout, '$.setupPending') IS NOT NULL)) AS leftovers`,
    ).bind(documentId),
  ).results[0];
  if (row?.workbooks !== 1) return 'workbook';
  if (row.strays !== 0) return 'tabs';
  if (row.leftovers !== 0) return 'layouts';
  return null;
}

export type SheetMigrationRunInput = {
  readonly env: DocumentEnv;
  readonly db: DocumentDb;
  readonly documentId: string;
  readonly documentName: string;
  readonly now: number;
  // A new tab's id.
  readonly newTabId: () => string;
  // The room's writes from outside (room-edits.ts), read when the run plans and again just before it writes.
  readonly edits: () => RoomEdits;
  // A split's second ask: the spreadsheet made from its seed.
  readonly spreadsheet?: SplitSpreadsheet | undefined;
};

// The plan converted from the sheets and charts the room holds now.
async function convertNow(input: SheetMigrationRunInput, plan: MovingSheetMigrationPlan) {
  const { env, documentId } = input;
  const [heads, tabs] = await Promise.all([
    listSheetHeads(env, documentId),
    tabBodiesInOrder(env, documentId, 0, RUN_TABS_MAX),
  ]);
  const headsById = new Map(heads.map((h) => [h.id, h]));
  const controls = new Map(plan.sheets.map((s) => [s.sheetId, s.controlCols]));
  const moved = heads.filter((h) => controls.has(h.id));
  const conversion = convertSheetMigration(
    plan,
    await sheetBodies(env, documentId, moved, controls),
    {
      documentId,
      // No person's locale or time zone is stored: every run takes the defaults (D527).
      settings: null,
      charts: chartsRead(tabs, headsById),
      newTabId: input.newTabId,
      rand: Math.random,
    },
  );
  return { conversion, headsById };
}

/** Run the migration of the room's document (migration.md "The run"); a failure writes nothing and is named. */
export async function sheetMigrationRun(input: SheetMigrationRunInput): Promise<SheetMigrationRun> {
  const { env, db, documentId, now } = input;
  if (await isSpreadsheet(env, documentId)) return { outcome: 'none' };
  const plan = planSheetMigration(
    await readMigrationInput(env, documentId, input.documentName, ALL_TABLES),
  );
  if (plan.kind === 'none') return { outcome: 'none' };
  // A split makes a spreadsheet of its own (migration.md "Split"): the seed first, then the document's half.
  if (plan.kind === 'split' && input.spreadsheet) return landSplit(input, plan, input.spreadsheet);
  // Only a quiet room is run (D538): one written to lately is tried again after the hour.
  const edits = input.edits();
  if (edits.at !== null && now - edits.at < SHEET_RUN_QUIET_MS)
    return { outcome: 'failed', reason: 'busy' };
  const { conversion, headsById } = await convertNow(input, plan);
  if (!conversion.ok) {
    const { k, sheetId } = conversion.refusal;
    return { outcome: 'failed', reason: `check=charts ${k} sheet=${sheetId}` };
  }
  if (plan.kind === 'split') {
    const seed = await splitSeed(env, documentId, plan, conversion, edits.count);
    return 'reason' in seed
      ? { outcome: 'failed', reason: seed.reason }
      : { outcome: 'split', seed };
  }
  const writes: D1PreparedStatement[] = [
    ...backupStatements(env, documentId, now),
    insertWorkbookStatement(env, documentId, conversion.record, now),
    // A spreadsheet made by the migration starts with no history (sheet-store.md "History"): none is recorded.
    historyRecordingStatement(env, documentId, false),
    ...conversion.tabs.flatMap((tab, at) =>
      tabWriteStatements(
        env,
        documentId,
        { id: tab.id, name: tab.name, kind: 'sheet', elements: [] },
        at,
        { advance: true },
        now,
      ),
    ),
    ...conversion.tabsRemoved.flatMap((tabId) => tabRowDeleteStatements(env, documentId, tabId)),
    ...tabOrderStatements(
      env,
      documentId,
      conversion.tabs.map((t) => t.id),
    ),
    ...conversion.sheets.flatMap((s) =>
      sheetStatements(env, documentId, s, headsById.get(s.sheetId)!, now),
    ),
    // A sheet left goes under a tab no document holds, as a spreadsheet's deleted sheet does, so it expires (D541).
    ...plan.sheetsLeft.map((sheetId) =>
      env.DOCUMENT_DB.prepare(
        'UPDATE sheets SET tab_id = ?, rev = rev + 1, updated_at = ? WHERE document_id = ? AND id = ?',
      ).bind(input.newTabId(), now, documentId, sheetId),
    ),
    ...styleCellsStatements(env, documentId, null),
    ...sheetSettleStatements(env, documentId, now),
    ...historyResetStatements(env, documentId),
  ];
  const landed = checkedRun(() =>
    db.transaction((run) => {
      if (input.edits().count !== edits.count) throw new SheetMigrationCheckError('edited');
      const before = conversion.sheets.map((s) => cellsDigestIn(env, run, documentId, s.sheetId));
      for (const statement of writes) run(statement);
      const after = conversion.sheets.map((s) => cellsDigestIn(env, run, documentId, s.sheetId));
      if (after.some((digest, i) => digest !== before[i]))
        throw new SheetMigrationCheckError('cells');
      const problem = shapeProblem(env, run, documentId);
      if (problem) throw new SheetMigrationCheckError(problem);
    }),
  );
  if (!landed.ok) return { outcome: 'failed', reason: landed.reason };
  return {
    outcome: 'migrated',
    kind: 'in-place',
    counts: plan.counts,
    tabsRemoved: conversion.tabsRemoved,
  };
}
