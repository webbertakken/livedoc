// A document's dry run of the Sheets migration (docs/specs/029-sheets/migration.md "How it runs"), inside its room:
// its tabs and stored sheets read into the planner's input, planned, and answered as counts. It reads through the
// room's read-only view, so it writes nothing; never content in its answer or its log.
import {
  planSheetMigration,
  type MigrationInput,
  type MigrationTab,
  type SheetMigrationCounts,
} from '@livedoc/sheets';
import { listSheetHeads, listSheetHeadsBeforeAxes, tabBodiesInOrder, type SheetHead } from '../db';
import { isSpreadsheet } from '../db/workbook';
import type { DocumentEnv } from '../types';

/** What a document would become: `none` (nothing to move, or a spreadsheet already), `in-place` or `split`. */
export type SheetMigrationDry = {
  kind: 'none' | 'in-place' | 'split';
  counts: SheetMigrationCounts;
  // Tabs that would go, and sheets nothing shows that would be left to expire.
  tabsRemoved: number;
  sheetsLeft: number;
};

/** A room's answer: the counts and the room's own Durable Object id, so its writes are read apart from other rooms'. */
export type SheetRoomDry = SheetMigrationDry & { readonly room: string };

// A document holds at most this many tabs to read in one dry run (its tab order is read in one query).
const DRY_TABS_MAX = 10_000;

const NONE: SheetMigrationDry = {
  kind: 'none',
  counts: { tabs: 0, sheets: 0, cells: 0, cardTables: 0, charts: 0 },
  tabsRemoved: 0,
  sheetsLeft: 0,
};

/** The tables a room holds; a room whose schema is behind lacks the newer ones, and a read asks only of those. */
export type RoomTables = ReadonlySet<string>;

function sheetHeads(
  env: DocumentEnv,
  documentId: string,
  tables: RoomTables,
): Promise<SheetHead[]> {
  if (!tables.has('sheets')) return Promise.resolve([]);
  return tables.has('sheet_axes')
    ? listSheetHeads(env, documentId)
    : listSheetHeadsBeforeAxes(env, documentId);
}

/** The planner's input as the room holds the document. */
export async function readMigrationInput(
  env: DocumentEnv,
  documentId: string,
  documentName: string,
  tables: RoomTables,
): Promise<MigrationInput> {
  const hasTabs = tables.has('tabs') && tables.has('document_tabs');
  const [tabs, heads] = await Promise.all([
    hasTabs ? tabBodiesInOrder(env, documentId, 0, DRY_TABS_MAX) : [],
    sheetHeads(env, documentId, tables),
  ]);
  return {
    documentName,
    tabs: tabs.map((t): MigrationTab => ({
      id: t.id,
      name: t.name,
      ...(t.kind ? { kind: t.kind } : {}),
      elements: t.elements,
    })),
    sheets: heads.map((h) => ({
      id: h.id,
      tabId: h.tabId,
      title: h.title,
      cellCount: h.cellCount,
      cardTables: (h.layout.cardTables ?? []).map((ct) => ({
        id: ct.id,
        ...(ct.controls ? { controls: ct.controls } : {}),
      })),
      setupPending: h.layout.setupPending === true,
    })),
  };
}

export async function sheetMigrationDry(
  env: DocumentEnv,
  documentId: string,
  documentName: string,
  tables: RoomTables,
): Promise<SheetMigrationDry> {
  // A spreadsheet is what the migration makes: nothing of it moves.
  if (tables.has('workbook') && (await isSpreadsheet(env, documentId))) return NONE;
  const plan = planSheetMigration(await readMigrationInput(env, documentId, documentName, tables));
  if (plan.kind === 'none') return NONE;
  return {
    kind: plan.kind,
    counts: plan.counts,
    tabsRemoved: plan.tabsRemoved.length,
    sheetsLeft: plan.sheetsLeft.length,
  };
}
