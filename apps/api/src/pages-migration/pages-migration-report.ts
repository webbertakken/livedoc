// The operator's read of the Pages migration's dry run (docs/specs/034-text-documents/migration.md "Running it"): every
// document's counts from D1 totalled, the documents holding pages counted, the failures named and the documents not
// counted yet counted. Pure, so the script that runs it through wrangler only fetches and prints.
import { PAGES_COUNT_COLUMNS, type PagesMigrationCounts } from './pages-migration-count';

const COUNT_KEYS = Object.keys(PAGES_COUNT_COLUMNS) as (keyof PagesMigrationCounts)[];

/** The two reads, both SELECT only: each document's counts, and the documents with none yet. */
export const PAGES_REPORT_QUERIES = [
  `SELECT document_id, kind, ${COUNT_KEYS.map((k) => PAGES_COUNT_COLUMNS[k]).join(', ')}, error
     FROM pages_migration_plans ORDER BY document_id`,
  `SELECT COUNT(*) AS n FROM documents d
     LEFT JOIN pages_migration_plans p ON p.document_id = d.id WHERE p.document_id IS NULL`,
] as const;

export type PagesPlanRow = {
  document_id: string;
  kind: 'none' | 'pages' | 'failed';
  error: string | null;
} & Record<(typeof PAGES_COUNT_COLUMNS)[keyof PagesMigrationCounts], number>;

export type PagesDryReport = {
  counted: number;
  withPages: number;
  totals: PagesMigrationCounts;
  failed: { documentId: string; error: string }[];
  uncounted: number;
  // Every document counted, none failed: the dry run is whole.
  complete: boolean;
};

export function pagesDryReportOf(rows: readonly PagesPlanRow[], uncounted: number): PagesDryReport {
  const totals = Object.fromEntries(COUNT_KEYS.map((k) => [k, 0])) as Record<
    keyof PagesMigrationCounts,
    number
  >;
  const failed: PagesDryReport['failed'] = [];
  let counted = 0;
  let withPages = 0;
  for (const row of rows) {
    if (row.kind === 'failed') {
      failed.push({ documentId: row.document_id, error: row.error ?? 'unknown' });
      continue;
    }
    counted++;
    if (row.kind === 'pages') withPages++;
    for (const key of COUNT_KEYS) totals[key] += row[PAGES_COUNT_COLUMNS[key]];
  }
  return {
    counted,
    withPages,
    totals,
    failed,
    uncounted,
    complete: failed.length === 0 && uncounted === 0,
  };
}

/** The report as the script prints it: the documents, every total by its column's name, each failure, what is left. */
export function formatPagesDryReport(report: PagesDryReport): string {
  const lines = [
    `documents counted: ${report.counted}`,
    `holding pages: ${report.withPages}`,
    ...COUNT_KEYS.map((key) => `${PAGES_COUNT_COLUMNS[key].padEnd(22)}${report.totals[key]}`),
    ...report.failed.map((f) => `failed ${f.documentId} ${f.error}`),
    `not counted yet: ${report.uncounted}`,
  ];
  return lines.join('\n');
}

/** The run's two reads, both SELECT only: each document's outcome, and the documents not run yet. */
export const PAGES_RUN_REPORT_QUERIES = [
  `SELECT document_id, outcome, tabs, articles, article_pages, infographic_pages, text_documents, error, room_id,
          restore_error
     FROM pages_migration_runs ORDER BY document_id`,
  `SELECT COUNT(*) AS n FROM documents d
     LEFT JOIN pages_migration_runs r ON r.document_id = d.id WHERE r.document_id IS NULL`,
] as const;

export type PagesRunRow = {
  document_id: string;
  outcome: 'none' | 'migrated' | 'failed' | 'restored';
  tabs: number;
  articles: number;
  article_pages: number;
  infographic_pages: number;
  text_documents: string | null;
  error: string | null;
  room_id: string | null;
  restore_error: string | null;
};

export type PagesRunReport = {
  run: number;
  migrated: { documentId: string; room: string | null; textDocuments: string[] }[];
  restored: number;
  totals: {
    articles: number;
    articlePages: number;
    infographicPages: number;
    textDocuments: number;
  };
  failed: { documentId: string; error: string }[];
  notRun: number;
  // Every document run, none failed: the run is whole.
  complete: boolean;
};

export function pagesRunReportOf(rows: readonly PagesRunRow[], notRun: number): PagesRunReport {
  const migrated: PagesRunReport['migrated'] = [];
  const failed: PagesRunReport['failed'] = [];
  const totals = { articles: 0, articlePages: 0, infographicPages: 0, textDocuments: 0 };
  let restored = 0;
  for (const row of rows) {
    if (row.outcome === 'failed') {
      failed.push({ documentId: row.document_id, error: row.error ?? 'unknown' });
      continue;
    }
    if (row.outcome === 'restored') restored++;
    if (row.outcome !== 'migrated') continue;
    const textDocuments = JSON.parse(row.text_documents ?? '[]') as string[];
    migrated.push({ documentId: row.document_id, room: row.room_id, textDocuments });
    totals.articles += row.articles;
    totals.articlePages += row.article_pages;
    totals.infographicPages += row.infographic_pages;
    totals.textDocuments += textDocuments.length;
  }
  return {
    run: rows.length - failed.length,
    migrated,
    restored,
    totals,
    failed,
    notRun,
    complete: failed.length === 0 && notRun === 0,
  };
}

/** The run's report as the script prints it: each migrated document, its room and text documents, the totals. */
export function formatPagesRunReport(report: PagesRunReport): string {
  return [
    `documents run: ${report.run}`,
    `migrated: ${report.migrated.length}`,
    `restored: ${report.restored}`,
    `articles ${report.totals.articles}`,
    `article_pages ${report.totals.articlePages}`,
    `infographic_pages ${report.totals.infographicPages}`,
    `text_documents ${report.totals.textDocuments}`,
    ...report.migrated.map(
      (m) => `  ${m.documentId} room=${m.room ?? '-'} text=${m.textDocuments.join(',') || '-'}`,
    ),
    ...report.failed.map((f) => `failed ${f.documentId} ${f.error}`),
    `not run yet: ${report.notRun}`,
  ].join('\n');
}
