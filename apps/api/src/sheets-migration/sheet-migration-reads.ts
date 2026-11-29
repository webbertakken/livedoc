// What a run of the Sheets migration reads of its document (docs/specs/029-sheets/migration.md "The run", "Its checks"):
// each moved sheet's body as the conversion takes it (which Controls columns a cell or formula holds), the charts
// anchored in its sheets, and each sheet's cells by count and digest, in a transaction or outside one.
import type { Element } from '@livedoc/document';
import {
  columnsHeld,
  type MigrationChart,
  type MigrationSheetBody,
  type StoredFormula,
} from '@livedoc/sheets';
import type { SheetHead } from '../db';
import type { DocumentEnv } from '../types';
import { migrationChartOf } from './sheet-migration-charts';

// The most tabs a document read in one run holds (its tab order read in one query).
export const RUN_TABS_MAX = 10_000;
// The tables a run reads: a room that runs holds them all.
export const ALL_TABLES: ReadonlySet<string> = new Set([
  'tabs',
  'document_tabs',
  'sheets',
  'sheet_axes',
]);

/** A statement run inside the room's transaction (DocumentDb.transaction). */
export type Run = (statement: D1PreparedStatement) => { results: Record<string, unknown>[] };

type CellKey = { row_id: string; col_id: string; input: string | null };

const CELLS_IN_KEY_ORDER = `SELECT row_id, col_id, input FROM sheet_cells WHERE document_id = ? AND sheet_id = ?
  ORDER BY row_id, col_id`;

// A sheet's cells by count and an FNV-1a digest of their ids and inputs, in key order.
function digestOf(rows: readonly CellKey[]): string {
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

/** A sheet's cells digest, read inside the transaction. */
export function cellsDigestIn(
  env: DocumentEnv,
  run: Run,
  documentId: string,
  sheetId: string,
): string {
  const statement = env.DOCUMENT_DB.prepare(CELLS_IN_KEY_ORDER).bind(documentId, sheetId);
  return digestOf(run(statement).results as CellKey[]);
}

/** Each named sheet's cells digest, read outside a transaction (a split's seed, a spreadsheet's read back). */
export async function cellsDigests(
  env: DocumentEnv,
  documentId: string,
  sheetIds: readonly string[],
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const sheetId of sheetIds) {
    const rows = await env.DOCUMENT_DB.prepare(CELLS_IN_KEY_ORDER)
      .bind(documentId, sheetId)
      .all<CellKey>();
    out[sheetId] = digestOf(rows.results ?? []);
  }
  return out;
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

/** Each moved sheet's body as the conversion takes it: its layout and the asked Controls columns it holds. */
export async function sheetBodies(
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

/** The charts anchored in the document's sheets, by element id, as the conversion takes them. */
export function chartsRead(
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
