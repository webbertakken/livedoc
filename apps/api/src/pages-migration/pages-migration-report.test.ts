import { describe, expect, it } from 'vitest';
import { NO_PAGES_COUNTS } from './pages-migration-count';
import {
  formatPagesDryReport,
  PAGES_REPORT_QUERIES,
  pagesDryReportOf,
  type PagesPlanRow,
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
