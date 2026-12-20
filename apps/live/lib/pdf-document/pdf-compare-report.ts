// Compare's report as the app makes it (docs/specs/035-pdf-documents/document-tools.md "The report"): the rows that hold
// a difference, each side's page drawn by its own engine at PDF_COMPARE_REPORT_DPI on its sheet, as a JPEG, with its
// tints placed as the view places them; the summary's lines and the list as the view words them. The writer lays it
// out (`writeCompareReport`); this gathers what it lays out.
import {
  PageView,
  PDF_COMPARE_REPORT_DPI,
  PDF_COMPARE_REPORT_MAX_SHEETS,
  type CompareDifference,
  type PageBitmap,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import type {
  CompareReport,
  CompareReportPage,
  CompareReportSheet,
  CompareReportTint,
} from '@livedoc/pdf-documents/summary';
import { downloadFileName } from '@livedoc/office-packages';
import { differenceName, PDF_COMPARE_COPY } from './pdf-compare';
import { rowOf, tintQuads, tintsOf } from './pdf-compare-tints';
import { UNTITLED_PDF } from './open-pdf-file';
import type { PdfCompareShown } from './usePdfCompare';

export const COMPARE_REPORT_COPY = {
  download: 'Download report',
  writing: 'Writing report…',
  failed: "The report couldn't be written.",
  title: 'Compare report',
  compared: (when: string) => `Compared ${when}`,
  capped: `The first ${PDF_COMPARE_REPORT_MAX_SHEETS} pages with differences are drawn; the list names them all.`,
  page: (side: string, page: number) => `${side}, page ${page}`,
  heading: (page: number) => `Page ${page}`,
  removed: (page: number) => `Page ${page} removed`,
} as const;

/** The report's file name: "<this document's name> compared.pdf". */
export const compareReportFileName = (documentName: string): string =>
  downloadFileName(`${documentName.trim() || UNTITLED_PDF} compared`, 'pdf', UNTITLED_PDF);

/** The rows holding a difference, in order, each once. */
export function reportRows(shown: PdfCompareShown): number[] {
  const rows = new Set(
    shown.differences.map((difference) => rowOf(shown.rows, difference, shown.textOnly)),
  );
  return [...rows].filter((row) => row >= 0).sort((a, b) => a - b);
}

/** A page drawn at `scale`, as a JPEG with its bitmap's matrix; null where it could not be drawn. */
export type ReportPageDraw = (
  engine: Pick<PdfEngine, 'drawPage'>,
  index: number,
  scale: number,
) => Promise<{ readonly jpeg: Uint8Array; readonly bitmap: PageBitmap } | null>;

type Side = 'left' | 'right';

async function pageOf(
  shown: PdfCompareShown,
  which: Side,
  index: number,
  outlined: boolean,
  fit: (width: number, height: number) => number,
  draw: ReportPageDraw,
): Promise<CompareReportPage> {
  const side = shown[which];
  const page = side.pages[index]!;
  const drawn = await draw(
    side.engine,
    index,
    fit(page.width, page.height) * (PDF_COMPARE_REPORT_DPI / 72),
  );
  if (!drawn) throw new Error(`page ${index + 1} of the ${which} side was not drawn`);
  const text = side.texts[index] ?? null;
  const tints = tintsOf(shown.differences, which, index, null).flatMap((tint) =>
    tintQuads(tint, text).map((quad): CompareReportTint => {
      const [ul, ur, ll, lr] = PageView.quadToView(drawn.bitmap.toView, quad).map(
        ({ x, y }) => [x, y] as const,
      );
      return { of: 'box' in tint ? 'object' : 'words', quad: [ul!, ur!, ll!, lr!] };
    }),
  );
  return {
    name: COMPARE_REPORT_COPY.page(side.name, index + 1),
    picture: { bytes: drawn.jpeg, format: 'jpeg' },
    width: page.width,
    height: page.height,
    tints,
    outlined,
  };
}

/** The difference's name as the list words it. */
const listOf = (differences: readonly CompareDifference[]): string[] =>
  differences.map(differenceName);

/**
 * The report of what `shown` shows, made `when`: each row holding a difference drawn on its sheet, up to
 * PDF_COMPARE_REPORT_MAX_SHEETS of them. `fit` is the writer's own fitting of a page to its column.
 */
export async function compareReportOf(
  shown: PdfCompareShown,
  when: string,
  fit: (width: number, height: number) => number,
  draw: ReportPageDraw,
): Promise<CompareReport> {
  const rows = reportRows(shown);
  const sheets: CompareReportSheet[] = [];
  for (const at of rows.slice(0, PDF_COMPARE_REPORT_MAX_SHEETS)) {
    const row = shown.rows[at]!;
    const outlined = (which: Side) =>
      !shown.textOnly && row.kind === (which === 'left' ? 'removed' : 'added');
    const empty = (which: Side) =>
      shown.textOnly
        ? PDF_COMPARE_COPY.noPage
        : which === 'left'
          ? PDF_COMPARE_COPY.added
          : PDF_COMPARE_COPY.removed;
    sheets.push({
      heading: shown.textOnly
        ? COMPARE_REPORT_COPY.heading(at + 1)
        : row.kind === 'removed'
          ? COMPARE_REPORT_COPY.removed(row.left + 1)
          : COMPARE_REPORT_COPY.heading(row.right + 1),
      left:
        row.kind === 'added'
          ? empty('left')
          : await pageOf(shown, 'left', row.left, outlined('left'), fit, draw),
      right:
        row.kind === 'removed'
          ? empty('right')
          : await pageOf(shown, 'right', row.right, outlined('right'), fit, draw),
    });
  }
  return {
    title: COMPARE_REPORT_COPY.title,
    lines: [
      shown.line,
      COMPARE_REPORT_COPY.compared(when),
      shown.cut ? `${shown.summary} ${PDF_COMPARE_COPY.cut}` : shown.summary,
      ...(rows.length > PDF_COMPARE_REPORT_MAX_SHEETS ? [COMPARE_REPORT_COPY.capped] : []),
    ],
    listHeading: PDF_COMPARE_COPY.differences,
    list: shown.differences.length > 0 ? listOf(shown.differences) : [PDF_COMPARE_COPY.none],
    sheets,
  };
}
