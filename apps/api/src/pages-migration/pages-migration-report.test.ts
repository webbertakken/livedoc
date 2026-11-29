import { describe, expect, it } from 'vitest';
import { NO_PAGES_COUNTS } from './pages-migration-count';
import {
  formatPagesDryReport,
  formatPagesRunReport,
  PAGES_REPORT_QUERIES,
  PAGES_RUN_REPORT_QUERIES,
  pagesDryReportOf,
  pagesRunReportOf,
  type PagesPlanRow,
  type PagesRunRow,
} from './pages-migration-report';

// docs/specs/034-text-documents/migration.md "Running it": the operator's read totals the counts, names every failure
// and says when the dry run is whole.

const row = (over: Partial<PagesPlanRow>): PagesPlanRow => ({
  document_id: 'd',
  kind: 'none',
  error: null,
  tabs_with_pages: 0,
  tabs_opening_in_pages: 0,
  pages_unchosen: 0,
  pages_infographic: 0,
  pages_article: 0,
  pages_slide: 0,
  pages_logo: 0,
  pages_wireframe: 0,
  articles: 0,
  article_blocks: 0,
  object_zones: 0,
  drawing_zones: 0,
  note_threads: 0,
  text_documents: 0,
  ...over,
});

describe('the Pages migration’s dry-run report', () => {
  it('reads with SELECTs only', () => {
    for (const query of PAGES_REPORT_QUERIES) expect(query.trim()).toMatch(/^SELECT /);
  });

  it('totals every count and the documents holding pages, and is whole when all are counted', () => {
    const report = pagesDryReportOf(
      [
        row({ document_id: 'a', kind: 'pages', articles: 2, text_documents: 2, pages_slide: 3 }),
        row({ document_id: 'b', kind: 'pages', articles: 1, text_documents: 1, article_blocks: 7 }),
        row({ document_id: 'c' }),
      ],
      0,
    );
    expect(report).toEqual({
      counted: 3,
      withPages: 2,
      totals: {
        ...NO_PAGES_COUNTS,
        articles: 3,
        textDocuments: 3,
        pagesSlide: 3,
        articleBlocks: 7,
      },
      failed: [],
      uncounted: 0,
      complete: true,
    });
    expect(formatPagesDryReport(report)).toContain('articles              3');
  });

  it('is not whole with a failure or a document not counted yet, and names each failure', () => {
    const failed = pagesDryReportOf(
      [row({ document_id: 'x', kind: 'failed', error: 'RoomNotReadyError' })],
      0,
    );
    expect(failed.complete).toBe(false);
    expect(failed.counted).toBe(0);
    expect(formatPagesDryReport(failed)).toContain('failed x RoomNotReadyError');
    const unnamed = pagesDryReportOf([row({ kind: 'failed', error: null })], 0);
    expect(unnamed.failed).toEqual([{ documentId: 'd', error: 'unknown' }]);
    const waiting = pagesDryReportOf([], 4);
    expect(waiting.complete).toBe(false);
    expect(formatPagesDryReport(waiting)).toContain('not counted yet: 4');
  });
});

describe('pagesRunReportOf', () => {
  const row = (extra: Partial<PagesRunRow>): PagesRunRow => ({
    document_id: 'd',
    outcome: 'none',
    tabs: 0,
    articles: 0,
    article_pages: 0,
    infographic_pages: 0,
    text_documents: null,
    error: null,
    room_id: null,
    restore_error: null,
    ...extra,
  });

  it('totals the migrated documents, names each with its room and text documents, and the failures', () => {
    const report = pagesRunReportOf(
      [
        row({ document_id: 'a', outcome: 'none' }),
        row({
          document_id: 'b',
          outcome: 'migrated',
          tabs: 1,
          articles: 2,
          article_pages: 3,
          infographic_pages: 1,
          text_documents: '["t1","t2"]',
          room_id: 'r-b',
        }),
        row({ document_id: 'c', outcome: 'failed', error: 'check=copy' }),
        row({ document_id: 'e', outcome: 'restored' }),
      ],
      0,
    );
    expect(report).toEqual({
      run: 3,
      migrated: [{ documentId: 'b', room: 'r-b', textDocuments: ['t1', 't2'] }],
      restored: 1,
      totals: { articles: 2, articlePages: 3, infographicPages: 1, textDocuments: 2 },
      failed: [{ documentId: 'c', error: 'check=copy' }],
      notRun: 0,
      complete: false,
    });
    expect(formatPagesRunReport(report)).toBe(
      [
        'documents run: 3',
        'migrated: 1',
        'restored: 1',
        'articles 2',
        'article_pages 3',
        'infographic_pages 1',
        'text_documents 2',
        '  b room=r-b text=t1,t2',
        'failed c check=copy',
        'not run yet: 0',
      ].join('\n'),
    );
  });

  it('is complete when every document ran and none failed', () => {
    expect(pagesRunReportOf([row({})], 0).complete).toBe(true);
    expect(pagesRunReportOf([row({})], 1).complete).toBe(false);
  });

  it('reads only', () => {
    for (const q of PAGES_RUN_REPORT_QUERIES) expect(q.trim().startsWith('SELECT')).toBe(true);
  });
});
