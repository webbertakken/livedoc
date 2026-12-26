// Which of a document's tabs are locked (docs/specs/006-document/locked-tabs.md), read from the stored bodies: by their
// own lock, or a drawing tab by its text document tab's. The text is searched before it is parsed, so a document
// without a lock costs no parse.
import type { DocumentEnv } from '../types';

const locks = (row: string) =>
  `(instr(${row}.data, '"locked":true') > 0 AND json_valid(${row}.data) AND json_extract(${row}.data, '$.locked') = 1)`;
const LOCKED = `(${locks('t')} OR (t.drawing_of IS NOT NULL
  AND EXISTS (SELECT 1 FROM tabs p WHERE p.id = t.drawing_of AND ${locks('p')})))`;

export async function lockedTabIds(
  env: DocumentEnv,
  documentId: string,
): Promise<ReadonlySet<string>> {
  const { results } = await env.DOCUMENT_DB.prepare(
    `SELECT t.id FROM tabs t JOIN document_tabs dt ON dt.tab_id = t.id
      WHERE dt.document_id = ? AND ${LOCKED}`,
  )
    .bind(documentId)
    .all<{ id: string }>();
  return new Set(results.map((r) => r.id));
}

export async function isTabLocked(
  env: DocumentEnv,
  documentId: string,
  tabId: string,
): Promise<boolean> {
  const row = await env.DOCUMENT_DB.prepare(
    `SELECT 1 AS locked FROM tabs t JOIN document_tabs dt ON dt.tab_id = t.id
      WHERE dt.document_id = ? AND t.id = ? AND ${LOCKED}`,
  )
    .bind(documentId, tabId)
    .first<{ locked: number }>();
  return row !== null;
}

/** The elements of each of the document's tabs that may show a Plan card, by tab. */
export async function planElementsByTab(
  env: DocumentEnv,
  documentId: string,
): Promise<ReadonlyMap<string, readonly object[]>> {
  const { results } = await env.DOCUMENT_DB.prepare(
    `SELECT t.id, json_extract(t.data, '$.elements') AS elements
       FROM tabs t JOIN document_tabs dt ON dt.tab_id = t.id
      WHERE dt.document_id = ? AND instr(t.data, '"plan-') > 0 AND json_valid(t.data)`,
  )
    .bind(documentId)
    .all<{ id: string; elements: string | null }>();
  return new Map(
    results.map((r) => [r.id, r.elements ? (JSON.parse(r.elements) as object[]) : []] as const),
  );
}
