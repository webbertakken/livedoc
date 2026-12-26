// The content summary built in the room (docs/specs/006-document/document-storage.md "The content
// summary"), from its own tables: the D1-era list subqueries (the first tab's count, documentStatsSql) and the empty
// clean-up's test, moved here unchanged. Pushed to D1 by the outbox's document unit and answered by `create`.
// In a spreadsheet a sheet tab counts its sheet's filled cells where a tab counts its elements; a text document counts
// its characters, from its digest (docs/specs/034-text-documents/live-editing-and-storage.md "The digest"). A tab that
// holds content none of those counts (a chart over empty cells, a page's text box) counts one: it has that to draw.

import type { ContentSummary } from '../db/content-summary';
import { documentStatsSql, readDocumentStats } from '../db/tab-stats';
import type { DocumentEnv } from '../types';
import { LIVE_TAB_KINDS } from '../live-tabs/live-tab-kinds';
import { layoutHoldsContentSql } from './sheet-content-sql';

type LiveTabKind = (typeof LIVE_TAB_KINDS)[number];

// Every live tab's digest counts and whether it says the tab holds content, whatever its kind
// (kinds-outside-the-canvas.md "Live state"), of every kind given, for the document's tabs; none without a kind.
const liveTabRows = (kinds: readonly LiveTabKind[]) =>
  kinds.length === 0
    ? 'SELECT NULL AS tab_id, 0 AS characters, 0 AS state_bytes, 0 AS has_content WHERE ?1 IS NULL AND 0'
    : kinds
        .map(
          (k) => `SELECT d.tab_id, d.characters, d.state_bytes, d.has_content
         FROM ${k.tables.digest} d JOIN document_tabs dt ON dt.tab_id = d.tab_id
        WHERE dt.document_id = ?1`,
        )
        .join('\n UNION ALL ');

// A tab's body holds content (docs/specs/013-workspace/empty-document-cleanup.md): an element, an article, a form, a
// stored file, a board's About or a filled dashboard slot, as `tabHoldsContent` (@livedoc/document) asks it of one tab in the
// editor. A body that is not JSON fails safe as content. A CASE, so SQLite stops at the first match.
const BODY_HAS_CONTENT = `CASE
       WHEN NOT json_valid(t.data) THEN 1
       WHEN COALESCE(json_array_length(t.data, '$.elements'), 0) > 0 THEN 1
       WHEN EXISTS (SELECT 1 FROM json_each(t.data, '$.articles')) THEN 1
       WHEN json_type(t.data, '$.form') = 'object' THEN 1
       WHEN json_type(t.data, '$.blob') = 'text' THEN 1
       WHEN COALESCE(json_extract(t.data, '$.esAbout'), '') <> '' THEN 1
       WHEN EXISTS (SELECT 1 FROM json_each(t.data, '$.dashboard.rows') r, json_each(r.value, '$.slots') s
                     WHERE json_type(s.value, '$.content') = 'object') THEN 1
       ELSE 0
     END`;

// Whether sheet `s` holds content beside its cells: in its layout, or a comment; a room without the comments' table
// has none.
const sheetHoldsMoreSql = (threads: boolean) => `CASE
       WHEN ${layoutHoldsContentSql('s.layout')} = 1 THEN 1
${
  threads
    ? '       WHEN EXISTS (SELECT 1 FROM sheet_threads h WHERE h.document_id = s.document_id AND h.sheet_id = s.id) THEN 1\n'
    : ''
}       ELSE 0
     END`;

type TabCountRow = {
  tab_id: string;
  element_count: number;
  has_content: number;
  // The tab names a stored file (a PDF document's): it always has that to draw.
  holds_file: number;
  // The tab is a text document.
  text_document: number;
};
// A spreadsheet's sheet tab: its sheets' filled cells, their stored bytes, and whether they hold content beside cells.
type SheetTabRow = { tab_id: string; cells: number; bytes: number; more: number };
// A live tab (a text document's): its characters, its stored state's bytes and whether it holds content, as its last
// digest counted them.
type LiveTabRow = { tab_id: string; characters: number; state_bytes: number; has_content: number };
/** A live tab counted from its state now, in place of its last digest's counts (content-recount.ts). */
export type LiveTabCount = { readonly characters: number; readonly hasContent: boolean };
// A spreadsheet's own row: what belongs to no sheet of it.
type WorkbookRow = { kept_bytes?: number; functions?: string | null; forms?: string | null };

// The document's first tab where it is a PDF tab (docs/specs/035-pdf-documents/starting-and-finding.md "Finding it"):
// its pages as they stand, from its digest, and what the room read of its stored file, if it has.
const FIRST_PDF_SQL = `SELECT d.pages AS pages, r.reading AS reading
         FROM document_tabs dt JOIN tabs t ON t.id = dt.tab_id
         LEFT JOIN pdf_digest d ON d.tab_id = t.id
         LEFT JOIN pdf_file_readings r ON r.blob = json_extract(t.data, '$.blob')
        WHERE dt.document_id = ?1 AND json_valid(t.data) AND json_extract(t.data, '$.kind') = 'pdf'
          AND dt.order_index = (SELECT MIN(order_index) FROM document_tabs WHERE document_id = ?1)`;
type FirstPdfRow = { pages: number | null; reading: string | null };

// A PDF document's facts for the lists: its pages, and whether its stored file is signed, protected or unreadable.
function pdfFactsOf(row: FirstPdfRow | undefined): Pick<ContentSummary, 'pdf'> {
  if (!row) return {};
  let state: unknown = null;
  let signed = false;
  let read = 0;
  try {
    const reading = row.reading
      ? (JSON.parse(row.reading) as { state?: unknown; signed?: unknown; names?: unknown })
      : null;
    state = reading?.state ?? null;
    signed = reading?.signed === true;
    read = Array.isArray(reading?.names) ? reading.names.length : 0;
  } catch {
    console.warn('[pdf] summary-reading-unreadable');
  }
  return {
    pdf: {
      // The digest counts the pages once a change names the stored file; until then the file's own, as read.
      pages: row.pages || read,
      ...(signed ? { signed: true as const } : {}),
      ...(state === 'protected' ? { protected: true as const } : {}),
      ...(state === 'unreadable' ? { unreadable: true as const } : {}),
    },
  };
}

// The statement as a room of the current schema asks it, built once.
const ALL_LIVE_TAB_ROWS = liveTabRows(LIVE_TAB_KINDS);

const holdsMany = (json: string | null | undefined): boolean => json != null && json !== '[]';

// What a spreadsheet holds outside its sheets: its named functions, the forms it takes responses from, and what its
// file held that LiveDoc keeps without drawing it.
const workbookHoldsContent = (row: WorkbookRow | undefined): boolean =>
  row !== undefined &&
  ((row.kept_bytes ?? 0) > 0 || holdsMany(row.functions) || holdsMany(row.forms));

/**
 * The summary, from the room's own tables. Given the tables a room's storage holds (`tables`, read by a read-only
 * view, whose schema may be behind), it asks only of those: a live tab kind whose digest table is not there yet has no
 * tab, and no `sheets` or `workbook` table means no spreadsheet (document-storage.md "Refreshing the summaries").
 * `recounted`: live tabs counted from their states now, by tab, in place of what their digests say.
 */
export async function contentSummaryOf(
  env: DocumentEnv,
  documentId: string,
  tables?: ReadonlySet<string>,
  recounted: ReadonlyMap<string, LiveTabCount> = new Map(),
): Promise<ContentSummary> {
  const kinds = tables ? LIVE_TAB_KINDS.filter((k) => tables.has(k.tables.digest)) : null;
  const liveTabRowsSql = kinds ? liveTabRows(kinds) : ALL_LIVE_TAB_ROWS;
  const spreadsheets = !tables || (tables.has('sheets') && tables.has('workbook'));
  const none = env.DOCUMENT_DB.prepare('SELECT 1 WHERE 0');
  const pdfs = !tables || (tables.has('pdf_digest') && tables.has('pdf_file_readings'));
  const [tabs, stats, sheetTabs, textDocumentTabs, workbook, firstPdf] =
    await env.DOCUMENT_DB.batch([
      env.DOCUMENT_DB.prepare(
        `SELECT dt.tab_id, COALESCE(t.element_count, -1) AS element_count, ${BODY_HAS_CONTENT} AS has_content,
              CASE WHEN json_valid(t.data) AND json_type(t.data, '$.blob') = 'text' THEN 1 ELSE 0 END AS holds_file,
              CASE WHEN json_valid(t.data) AND json_extract(t.data, '$.kind') = 'text-document' THEN 1 ELSE 0 END
                AS text_document
         FROM document_tabs dt JOIN tabs t ON t.id = dt.tab_id
        WHERE dt.document_id = ?
        ORDER BY dt.order_index ASC`,
      ).bind(documentId),
      env.DOCUMENT_DB.prepare(`SELECT ${documentStatsSql('?1')}`).bind(documentId),
      // Only a spreadsheet's, and only sheets on a tab the document holds (a deleted tab's waits to expire).
      spreadsheets
        ? env.DOCUMENT_DB.prepare(
            `SELECT s.tab_id, SUM(s.cell_count) AS cells, SUM(s.cell_bytes) AS bytes,
                MAX(${sheetHoldsMoreSql(!tables || tables.has('sheet_threads'))}) AS more
         FROM sheets s JOIN document_tabs dt ON dt.document_id = s.document_id AND dt.tab_id = s.tab_id
        WHERE s.document_id = ?1 AND EXISTS (SELECT 1 FROM workbook w WHERE w.document_id = ?1)
        GROUP BY s.tab_id`,
          ).bind(documentId)
        : none,
      env.DOCUMENT_DB.prepare(liveTabRowsSql).bind(documentId),
      spreadsheets
        ? env.DOCUMENT_DB.prepare('SELECT * FROM workbook WHERE document_id = ?').bind(documentId)
        : none,
      pdfs ? env.DOCUMENT_DB.prepare(FIRST_PDF_SQL).bind(documentId) : none,
    ]);
  const rows = (tabs?.results ?? []) as TabCountRow[];
  const sheets = new Map(((sheetTabs?.results ?? []) as SheetTabRow[]).map((r) => [r.tab_id, r]));
  const texts = new Map(
    ((textDocumentTabs?.results ?? []) as LiveTabRow[]).map((r) => [r.tab_id, r]),
  );
  for (const [tabId, { characters, hasContent }] of recounted)
    texts.set(tabId, {
      tab_id: tabId,
      characters,
      state_bytes: texts.get(tabId)?.state_bytes ?? 0,
      has_content: hasContent ? 1 : 0,
    });
  const book = workbook?.results?.[0] as WorkbookRow | undefined;
  const countOf = (row: TabCountRow): number => {
    const sheet = sheets.get(row.tab_id);
    const text = texts.get(row.tab_id);
    const count = sheet ? sheet.cells : (text?.characters ?? row.element_count);
    // A PDF's live changes count no characters, and a tab stored before its file was counted says 0: its file is
    // still there to draw, as is a chart over empty cells or a page's text box, so its thumbnail is asked for.
    const drawn = row.holds_file === 1 || text?.has_content === 1 || sheet?.more === 1;
    return drawn ? Math.max(1, count) : count;
  };
  const tabCounts: Record<string, number> = {};
  for (const row of rows) tabCounts[row.tab_id] = countOf(row);
  const raw = (stats?.results?.[0] as { doc_stats?: string | null } | undefined)?.doc_stats;
  return {
    v: 1,
    tabs: rows.length,
    firstTabCount: rows[0] ? countOf(rows[0]) : null,
    tabCounts,
    stats: withText(withCells(readDocumentStats(raw ?? null), [...sheets.values()]), [
      ...texts.values(),
    ]),
    hasContent:
      workbookHoldsContent(book) ||
      rows.some((r) => {
        const sheet = sheets.get(r.tab_id);
        return (
          r.has_content === 1 ||
          texts.get(r.tab_id)?.has_content === 1 ||
          (sheet !== undefined && (sheet.cells > 0 || sheet.more === 1))
        );
      }),
    ...(book ? { spreadsheet: true as const } : {}),
    ...(rows.some((r) => r.text_document === 1) ? { textDocument: true as const } : {}),
    ...pdfFactsOf(firstPdf?.results?.[0] as FirstPdfRow | undefined),
  };
}

// A spreadsheet's stats: its filled cells are its elements, and their bytes join the tabs'.
function withCells(
  stats: ContentSummary['stats'],
  sheets: readonly SheetTabRow[],
): ContentSummary['stats'] {
  if (!stats || sheets.length === 0) return stats;
  let cells = 0;
  let bytes = 0;
  for (const s of sheets) {
    cells += s.cells;
    bytes += s.bytes;
  }
  return { ...stats, elements: cells, bytes: stats.bytes + bytes };
}

// A text document's stats: its characters join the elements, its stored state's bytes the tabs'.
function withText(
  stats: ContentSummary['stats'],
  texts: readonly LiveTabRow[],
): ContentSummary['stats'] {
  if (!stats || texts.length === 0) return stats;
  let characters = 0;
  let bytes = 0;
  for (const t of texts) {
    characters += t.characters;
    bytes += t.state_bytes;
  }
  return { ...stats, elements: stats.elements + characters, bytes: stats.bytes + bytes };
}
