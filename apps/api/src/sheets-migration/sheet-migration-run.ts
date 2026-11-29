// A document's run of the Sheets migration inside its room (docs/specs/029-sheets/migration.md "The run"): planned
// again from what the room holds now, converted (`convertSheetMigration`), and carried out in one transaction that
// keeps the way back first (sheet-migration-backup.ts) and reads back what it wrote before it lands ("Its checks").
// A document already a spreadsheet, or with nothing to move, answers `none`: the run is idempotent.
import type { Element } from '@livedoc/document';
import {
  columnsHeld,
  convertSheetMigration,
  planSheetMigration,
  type ConvertedSheet,
  type MigrationChart,
  type MigrationSheetBody,
  type SheetMigrationCounts,
  type StoredFormula,
} from '@livedoc/sheets';
import { axisWriteStatements, layoutWithoutAxes } from '../db/sheet-axes';
import { sheetSettleStatements } from '../db/sheet-refs';
import { styleCellsStatements } from '../db/sheet-styles';
import { listSheetHeads, tabBodiesInOrder, type SheetHead } from '../db';
import { tabWriteStatements } from '../db/tabs';
import { insertWorkbookStatement, isSpreadsheet, tabOrderStatements } from '../db/workbook';
import type { DocumentDb } from '../document-room/document-db';
import type { DocumentEnv } from '../types';
import { backupStatements } from './sheet-migration-backup';
import { migrationChartOf } from './sheet-migration-charts';
import { readMigrationInput } from './sheet-migration-dry';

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
  | { readonly outcome: 'failed'; readonly reason: string };

/** A room's answer: its outcome and the room's own Durable Object id. */
export type SheetRoomRun = SheetMigrationRun & { readonly room: string };

/** A check of the run that failed: the transaction rolled back, the document failed by its name. */
export class SheetMigrationCheckError extends Error {
  readonly check: string;
  constructor(check: string) {
    super(`check=${check}`);
    this.name = 'SheetMigrationCheckError';
    this.check = check;
  }
}

// The most tabs a document read in one run holds (its tab order read in one query).
const RUN_TABS_MAX = 10_000;
const ALL_TABLES: ReadonlySet<string> = new Set(['tabs', 'document_tabs', 'sheets', 'sheet_axes']);

type Run = (statement: D1PreparedStatement) => { results: Record<string, unknown>[] };

// A sheet's cells by count and an FNV-1a digest of their ids and inputs, in key order, read in the transaction.
function cellsDigest(env: DocumentEnv, run: Run, documentId: string, sheetId: string): string {
  const rows = run(
    env.DOCUMENT_DB.prepare(
      `SELECT row_id, col_id, input FROM sheet_cells WHERE document_id = ? AND sheet_id = ?
        ORDER BY row_id, col_id`,
    ).bind(documentId, sheetId),
  ).results as { row_id: string; col_id: string; input: string | null }[];
  let hash = 0x811c9dc5;
  for (const row of rows) {
    const text = `${row.row_id}\u001f${row.col_id}\u001f${row.input ?? ''}\u001e`;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
  }
  return `${rows.length}:${hash.toString(16)}`;
}

// The document's formulas with the sheet each is on: what a Controls column may be read by.
async function documentFormulas(
  env: DocumentEnv,
  documentId: string,
): Promise<{ sheetId: string; formula: StoredFormula }[]> {
  const rows = await env.DOCUMENT_DB.prepare(
    `SELECT sheet_id, input FROM sheet_cells WHERE document_id = ? AND input LIKE '{"f":%'`,
  )
    .bind(documentId)
    .all<{ sheet_id: string; input: string }>();
  return (rows.results ?? []).flatMap((row) => {
    const parsed = JSON.parse(row.input) as { f?: StoredFormula };
    return parsed.f && Array.isArray(parsed.f.r)
      ? [{ sheetId: row.sheet_id, formula: parsed.f }]
      : [];
  });
}

async function filledColumns(
  env: DocumentEnv,
  documentId: string,
  sheetId: string,
  cols: readonly string[],
): Promise<Set<string>> {
  if (cols.length === 0) return new Set();
  const rows = await env.DOCUMENT_DB.prepare(
    `SELECT DISTINCT col_id FROM sheet_cells
      WHERE document_id = ? AND sheet_id = ? AND col_id IN (SELECT value FROM json_each(?))`,
  )
    .bind(documentId, sheetId, JSON.stringify(cols))
    .all<{ col_id: string }>();
  return new Set((rows.results ?? []).map((r) => r.col_id));
}

async function sheetBodies(
  env: DocumentEnv,
  documentId: string,
  heads: readonly SheetHead[],
  controls: ReadonlyMap<string, readonly string[]>,
): Promise<Map<string, MigrationSheetBody>> {
  const asking = [...controls.values()].some((cols) => cols.length > 0);
  const formulas = asking ? await documentFormulas(env, documentId) : [];
  const out = new Map<string, MigrationSheetBody>();
  for (const head of heads) {
    const asked = controls.get(head.id)!;
    const colsHeld = asked.length
      ? columnsHeld({
          sheetId: head.id,
          title: head.title,
          layout: head.layout,
          asked,
          filled: await filledColumns(env, documentId, head.id, asked),
          formulas,
        })
      : new Set<string>();
    out.set(head.id, { layout: head.layout, colsHeld });
  }
  return out;
}

function chartsRead(
  tabs: readonly { elements: readonly Element[] }[],
  heads: ReadonlyMap<string, SheetHead>,
): Map<string, MigrationChart> {
  const out = new Map<string, MigrationChart>();
  for (const tab of tabs)
    for (const el of tab.elements) {
      if (el.type !== 'shape' || !el.chartSource) continue;
      const head = heads.get(el.chartSource.sheetId);
      const chart = head && migrationChartOf(el, head.layout);
      if (chart) out.set(el.id, chart);
    }
  return out;
}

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
};

/** Run the migration of the room's document (migration.md "The run"); a failure writes nothing and is named. */
export async function sheetMigrationRun(input: SheetMigrationRunInput): Promise<SheetMigrationRun> {
  const { env, db, documentId, now } = input;
  if (await isSpreadsheet(env, documentId)) return { outcome: 'none' };
  const plan = planSheetMigration(
    await readMigrationInput(env, documentId, input.documentName, ALL_TABLES),
  );
  if (plan.kind === 'none') return { outcome: 'none' };
  // A split makes a spreadsheet of its own (migration.md "Split"), built in its own slice: refused by name till then.
  if (plan.kind === 'split') return { outcome: 'failed', reason: 'split_unbuilt' };
  const [heads, tabs] = await Promise.all([
    listSheetHeads(env, documentId),
    tabBodiesInOrder(env, documentId, 0, RUN_TABS_MAX),
  ]);
  const headsById = new Map(heads.map((h) => [h.id, h]));
  const controls = new Map(plan.sheets.map((s) => [s.sheetId, s.controlCols]));
  const moved = heads.filter((h) => controls.has(h.id));
  const converted = convertSheetMigration(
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
  if (!converted.ok) {
    const { k, sheetId } = converted.refusal;
    return { outcome: 'failed', reason: `check=charts ${k} sheet=${sheetId}` };
  }
  const writes: D1PreparedStatement[] = [
    ...backupStatements(env, documentId, now),
    insertWorkbookStatement(env, documentId, converted.record, now),
    ...converted.tabs.flatMap((tab, at) =>
      tabWriteStatements(
        env,
        documentId,
        { id: tab.id, name: tab.name, kind: 'sheet', elements: [] },
        at,
        { advance: true },
        now,
      ),
    ),
    ...converted.tabsRemoved.flatMap((tabId) => [
      env.DOCUMENT_DB.prepare(
        'DELETE FROM document_tabs WHERE document_id = ? AND tab_id = ?',
      ).bind(documentId, tabId),
      env.DOCUMENT_DB.prepare(
        'DELETE FROM tabs WHERE id = ? AND NOT EXISTS (SELECT 1 FROM document_tabs WHERE tab_id = ?)',
      ).bind(tabId, tabId),
    ]),
    ...tabOrderStatements(
      env,
      documentId,
      converted.tabs.map((t) => t.id),
    ),
    ...converted.sheets.flatMap((s) =>
      sheetStatements(env, documentId, s, headsById.get(s.sheetId)!, now),
    ),
    ...styleCellsStatements(env, documentId, null),
    ...sheetSettleStatements(env, documentId, now),
  ];
  try {
    db.transaction((run) => {
      const before = converted.sheets.map((s) => cellsDigest(env, run, documentId, s.sheetId));
      for (const statement of writes) run(statement);
      const after = converted.sheets.map((s) => cellsDigest(env, run, documentId, s.sheetId));
      if (after.some((d, i) => d !== before[i])) throw new SheetMigrationCheckError('cells');
      const problem = shapeProblem(env, run, documentId);
      if (problem) throw new SheetMigrationCheckError(problem);
    });
  } catch (error) {
    if (error instanceof SheetMigrationCheckError)
      return { outcome: 'failed', reason: error.message };
    throw error;
  }
  return {
    outcome: 'migrated',
    kind: 'in-place',
    counts: plan.counts,
    tabsRemoved: converted.tabsRemoved,
  };
}
