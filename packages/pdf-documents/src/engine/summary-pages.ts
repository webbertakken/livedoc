// A comments summary written as a PDF (docs/specs/035-pdf-documents/comments.md "Summary"): its threads as parts set
// in the summaries' look (summary-layout.ts), tagged, each page heading a bookmark, written by LiveDoc's one PDF
// writer (laid-out-pages.ts). Loaded where a summary or Compare's report is asked for, never before.
import { headLine, wordLines, type CommentsSummary } from '../comments-summary';
import { writeLaidOutPages, type LaidOutWritten } from './laid-out-pages';
import {
  laidOutSummary,
  loadSummaryMeasure,
  SUMMARY_FACES,
  SUMMARY_QUIET,
  SUMMARY_SIZES,
  summaryStyle,
  type SummaryPart,
} from './summary-layout';
import type { MarkFaceSource } from './typesetter';

export { SUMMARY_PAGE, wrapped } from './summary-layout';
export {
  reportFitScale,
  writeCompareReport,
  type CompareReport,
  type CompareReportPage,
  type CompareReportSheet,
  type CompareReportTint,
} from './compare-report-pages';

/** (default) How far a comment's words are set in from the byline, in points. */
const WORDS_INDENT = 12;
/** (default) The space before each kind of part, in points. */
const GAP = { count: 2, heading: 18, head: 10, byline: 4, words: 1 } as const;

function partsOf(summary: CommentsSummary): SummaryPart[] {
  const parts: SummaryPart[] = [
    { role: 'H1', lines: [summary.title], ...summaryStyle(SUMMARY_SIZES.title, true), gap: 0 },
    {
      role: 'P',
      lines: [summary.count],
      ...summaryStyle(SUMMARY_SIZES.count, false, SUMMARY_QUIET),
      gap: GAP.count,
    },
  ];
  for (const section of summary.sections) {
    parts.push({
      role: 'H2',
      lines: [section.heading],
      ...summaryStyle(SUMMARY_SIZES.heading, true),
      gap: GAP.heading,
      heading: true,
    });
    for (const thread of section.threads) {
      parts.push({
        role: 'H3',
        lines: [headLine(thread)],
        ...summaryStyle(SUMMARY_SIZES.head, true),
        gap: GAP.head,
      });
      for (const comment of thread.comments) {
        parts.push({
          role: 'P',
          lines: [comment.byline],
          ...summaryStyle(SUMMARY_SIZES.byline, false, SUMMARY_QUIET),
          gap: GAP.byline,
        });
        const words = wordLines(comment.words);
        if (words.length > 0)
          parts.push({
            role: 'P',
            lines: words,
            ...summaryStyle(SUMMARY_SIZES.words, false),
            indent: WORDS_INDENT,
            gap: GAP.words,
          });
      }
    }
  }
  return parts;
}

/**
 * The summary as a PDF made `at`; `source` answers the mark faces' files, as a bake's source does. Refused where the
 * mark faces or the shaper do not load (`face`).
 */
export async function writeCommentsSummary(
  summary: CommentsSummary,
  source: MarkFaceSource,
  at: Date = new Date(),
): Promise<LaidOutWritten> {
  const parts = partsOf(summary);
  const measure = await loadSummaryMeasure(parts, source);
  if (!measure) return { ok: false, refusal: 'face' };
  const laid = laidOutSummary(parts, measure);
  return writeLaidOutPages(
    {
      title: summary.title,
      created: at,
      faces: SUMMARY_FACES,
      pages: laid.pages,
      outline: laid.outline,
      tags: [{ role: 'Sect', kids: laid.tags }],
    },
    source,
  );
}

export { fetchMarkFace } from './fetch-mark-face';
