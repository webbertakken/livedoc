// The room's half of a split (docs/specs/029-sheets/migration.md "Split"), asked twice. First: the moved sheets as the
// spreadsheet takes them (each on a sheet tab of its own, its id kept, D536), cells whole, with a digest of each one's
// cells, writing nothing. Then, once the spreadsheet holds them: one transaction keeps the way back, removes every
// Sheet tab, puts a new Dashboard of the first one's name in its place (D537) linking the spreadsheet, takes the
// Sheets and their anchored charts off the tabs that stay, and reads back what it wrote ("Its checks").
import type { SheetCellDto, SheetCreateRequest } from '@livedoc/api-schema';
import { spreadsheetDashboard, type Tab } from '@livedoc/document';
import {
  WORKBOOK_FORMS_MAX,
  type MovingSheetMigrationPlan,
  type SheetMigrationCounts,
  type SheetMigrationConversion,
  type WorkbookRecord,
} from '@livedoc/sheets';
import { listSheets, tabBodiesInOrder } from '../db';
import { sheetSettleStatements } from '../db/sheet-refs';
import { tabRowDeleteStatements, tabWriteStatements } from '../db/tabs';
import { tabOrderStatements } from '../db/workbook';
import type { DocumentDb } from '../document-room/document-db';
import type { RoomEdits } from '../document-room/room-edits';
import type { DocumentEnv, TabDTO } from '../types';
import { backupStatements } from './sheet-migration-backup';
import { checkedRun, SheetMigrationCheckError } from './sheet-migration-check';
import { cellsDigestIn, cellsDigests, RUN_TABS_MAX, type Run } from './sheet-migration-reads';
import {
  repointTab,
  splitFormConnections,
  staleReference,
  type SplitTargets,
} from './sheet-migration-repoint';

/** The Dashboard's name in a split with no Sheet tab to take the name of (D542). */
export const SHEETS_DASHBOARD_NAME = 'Sheets';

/** A moved sheet as the spreadsheet's create takes it: its id kept, its cells whole. */
export type SplitSheet = SheetCreateRequest & { id: string; cells: SheetCellDto[] };

/** The first ask's answer: the spreadsheet to make, and each moved sheet's cells digest to land against. */
export type SheetSplitSeed = {
  readonly name: string;
  readonly workbook: WorkbookRecord;
  readonly tabs: Tab[];
  readonly sheets: SplitSheet[];
  readonly digests: Record<string, string>;
  // The room's count of writes from outside when the seed was read (room-edits.ts): the second ask lands against it.
  readonly edits: number;
};

/** The spreadsheet made from the seed, for the second ask. */
export type SplitSpreadsheet = {
  readonly documentId: string;
  readonly name: string;
  readonly digests: Readonly<Record<string, string>>;
  // The seed's count of the room's writes from outside: any write since fails the landing (`check=edited`).
  readonly edits: number;
};

/** The second ask's answer: landed, or failed by name with nothing written. */
export type SplitLanded =
  | {
      readonly outcome: 'migrated';
      readonly kind: 'split';
      readonly counts: SheetMigrationCounts;
      readonly tabsRemoved: readonly string[];
      readonly spreadsheetId: string;
    }
  | { readonly outcome: 'failed'; readonly reason: string };

type Converted = Extract<SheetMigrationConversion, { ok: true }>;

/**
 * The first ask: the seed of the spreadsheet a split makes, read without writing, its workbook keeping the connection
 * of each form answering into a moved sheet; `check=forms` when more forms answer into them than a workbook keeps.
 */
export async function splitSeed(
  env: DocumentEnv,
  documentId: string,
  plan: MovingSheetMigrationPlan,
  converted: Converted,
  edits: number,
): Promise<SheetSplitSeed | { readonly reason: string }> {
  const ids = converted.sheets.map((s) => s.sheetId);
  const tabs = (await tabBodiesInOrder(env, documentId, 0, RUN_TABS_MAX)).map(storedTab);
  const forms = splitFormConnections(tabs, documentId, new Set(ids));
  if (forms.length > WORKBOOK_FORMS_MAX) return { reason: 'check=forms' };
  const stored = new Map(
    (await listSheets(env, documentId, { ids })).map((s) => [s.id, s.cells ?? []]),
  );
  return {
    name: plan.name,
    workbook: forms.length ? { ...converted.record, forms } : converted.record,
    tabs: converted.tabs.map((t) => ({ id: t.id, name: t.name, kind: 'sheet', elements: [] })),
    sheets: converted.sheets.map((s) => ({
      id: s.sheetId,
      tabId: s.tabId,
      title: s.title,
      layout: s.layout,
      cells: stored.get(s.sheetId) ?? [],
    })),
    digests: await cellsDigests(env, documentId, ids),
    edits,
  };
}

// A tab as its write takes it: the read's own fields (its document, place, revision, folder) left out.
function storedTab(dto: TabDTO): Tab {
  const tab: Partial<TabDTO> = { ...dto };
  delete tab.documentId;
  delete tab.orderIndex;
  delete tab.updatedAt;
  delete tab.rev;
  delete tab.folder;
  return tab as Tab;
}

// What the document holds once its half landed: no Sheet tab, no Sheet nor chart anchored in one on any tab
// (`tabs`), and the Dashboard naming the spreadsheet (`link`).
function splitProblem(
  env: DocumentEnv,
  run: Run,
  documentId: string,
  dashboardId: string,
  spreadsheetId: string,
): string | null {
  const row = run(
    env.DOCUMENT_DB.prepare(
      `SELECT (SELECT COUNT(*) FROM document_tabs dt JOIN tabs t ON t.id = dt.tab_id
                WHERE dt.document_id = ?1
                  AND (t.kind IS 'sheet' OR EXISTS (SELECT 1 FROM json_each(t.data, '$.elements') e
                        WHERE json_extract(e.value, '$.shape') = 'plan-sheet'
                           OR (json_extract(e.value, '$.chartSource') IS NOT NULL
                               AND json_extract(e.value, '$.sheetAnchor') IS NOT NULL)))) AS strays,
              (SELECT COUNT(*) FROM document_tabs dt JOIN tabs t ON t.id = dt.tab_id
                WHERE dt.document_id = ?1 AND t.id = ?2 AND t.kind = 'dashboard'
                  AND instr(t.data, ?3) > 0) AS linked`,
    ).bind(documentId, dashboardId, `"documentId":"${spreadsheetId}"`),
  ).results[0];
  if (row?.strays !== 0) return 'tabs';
  if (row.linked !== 1) return 'link';
  return null;
}

// Every tab of the document as it reads back in the transaction, none still naming what moved (`repoint`).
function repointProblem(
  env: DocumentEnv,
  run: Run,
  documentId: string,
  to: SplitTargets,
): string | null {
  const rows = run(
    env.DOCUMENT_DB.prepare(
      'SELECT t.id, t.name, t.data FROM document_tabs dt JOIN tabs t ON t.id = dt.tab_id WHERE dt.document_id = ?',
    ).bind(documentId),
  ).results as { id: string; name: string; data: string }[];
  for (const row of rows) {
    const tab = {
      ...(JSON.parse(row.data) as Omit<Tab, 'id' | 'name'>),
      id: row.id,
      name: row.name,
    };
    if (staleReference(tab, to)) return 'repoint';
  }
  return null;
}

export type SplitLandInput = {
  readonly env: DocumentEnv;
  readonly db: DocumentDb;
  readonly documentId: string;
  readonly now: number;
  readonly newTabId: () => string;
  readonly edits: () => RoomEdits;
};

/** The second ask: the document's half of the split, in one checked transaction. */
export async function landSplit(
  input: SplitLandInput,
  plan: MovingSheetMigrationPlan,
  spreadsheet: SplitSpreadsheet,
): Promise<SplitLanded> {
  const { env, documentId, now } = input;
  const moving = plan.sheets.map((s) => s.sheetId).sort();
  const held = Object.keys(spreadsheet.digests).sort();
  if (moving.join('\n') !== held.join('\n')) return { outcome: 'failed', reason: 'check=plan' };
  const tabs = (await tabBodiesInOrder(env, documentId, 0, RUN_TABS_MAX)).map(storedTab);
  const removed = new Set(plan.tabsRemoved);
  // Where the first Sheet tab was; with none, right after the first tab a moved Sheet sat on, named "Sheets" (D542).
  const first = tabs.find((t) => removed.has(t.id));
  const leavingTabs = new Set(plan.elementsRemoved.map((e) => e.tabId));
  const beside = first ? null : tabs.find((t) => leavingTabs.has(t.id));
  if (!first && !beside) return { outcome: 'failed', reason: 'check=plan' };
  const dashboard: Tab = {
    id: input.newTabId(),
    name: first ? first.name : SHEETS_DASHBOARD_NAME,
    kind: 'dashboard',
    opensIn: 'plan',
    elements: [],
    dashboard: spreadsheetDashboard(spreadsheet.documentId, input.newTabId),
  };
  const leaving = new Map(plan.elementsRemoved.map((e) => [e.tabId, new Set(e.ids)]));
  const targets: SplitTargets = {
    spreadsheetId: spreadsheet.documentId,
    moved: new Set(moving),
    sheetTabs: removed,
  };
  const order = tabs.flatMap((t) =>
    t === first ? [dashboard] : removed.has(t.id) ? [] : t === beside ? [t, dashboard] : [t],
  );
  const writes: D1PreparedStatement[] = [
    ...backupStatements(env, documentId, now),
    ...plan.tabsRemoved.flatMap((tabId) => tabRowDeleteStatements(env, documentId, tabId)),
    ...order.flatMap((tab, at) => {
      const gone = leaving.get(tab.id);
      const kept = gone ? { ...tab, elements: tab.elements.filter((e) => !gone.has(e.id)) } : tab;
      const next = tab === dashboard ? tab : repointTab(kept, targets);
      if (next === tab && tab !== dashboard) return [];
      return tabWriteStatements(env, documentId, next, at, { advance: true }, now);
    }),
    ...tabOrderStatements(
      env,
      documentId,
      order.map((t) => t.id),
    ),
    ...sheetSettleStatements(env, documentId, now),
  ];
  const landed = checkedRun(() =>
    input.db.transaction((run) => {
      if (input.edits().count !== spreadsheet.edits) throw new SheetMigrationCheckError('edited');
      for (const sheetId of moving)
        if (cellsDigestIn(env, run, documentId, sheetId) !== spreadsheet.digests[sheetId])
          throw new SheetMigrationCheckError('cells');
      for (const statement of writes) run(statement);
      const problem =
        splitProblem(env, run, documentId, dashboard.id, spreadsheet.documentId) ??
        repointProblem(env, run, documentId, targets);
      if (problem) throw new SheetMigrationCheckError(problem);
    }),
  );
  if (!landed.ok) return { outcome: 'failed', reason: landed.reason };
  return {
    outcome: 'migrated',
    kind: 'split',
    counts: plan.counts,
    tabsRemoved: plan.tabsRemoved,
    spreadsheetId: spreadsheet.documentId,
  };
}
