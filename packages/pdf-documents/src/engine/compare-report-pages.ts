// Compare's report written as a PDF (docs/specs/035-pdf-documents/document-tools.md "The report"): first pages in the
// summaries' look (the title, the lines naming the two and what was found, every difference named), then a landscape
// sheet a row: its heading, each side's name above its column, the two pages drawn side by side, fitted, and tinted as
// the compare view tints them. Tagged: headings, each sheet's a bookmark, each page drawn a figure with its name; the
// tints are artifacts. Pure but for the typesetter, so the app draws the pages and this lays them out.
import { COMPARE_TINT } from '../compare-texts';
import { PDF_COMPARE_REPORT_MAX_SHEETS } from '../limits';
import {
  writeLaidOutPages,
  type LaidOutHeading,
  type LaidOutItem,
  type LaidOutPage,
  type LaidOutTag,
  type LaidOutWritten,
} from './laid-out-pages';
import {
  laidOutSummary,
  loadSummaryMeasure,
  RIGHT_TO_LEFT,
  SUMMARY_BOLD,
  SUMMARY_FACES,
  SUMMARY_INK,
  SUMMARY_QUIET,
  SUMMARY_REGULAR,
  SUMMARY_SIZES,
  summaryStyle,
  type SummaryMeasure,
  type SummaryPart,
} from './summary-layout';
import type { MarkFaceSource } from './typesetter';

/** A point of a page as drawn, in points from its top left. */
export type ReportPoint = readonly [x: number, y: number];

/** A difference's tint on a page: a word's quad (upper left, upper right, lower left, lower right), or an object's. */
export type CompareReportTint = {
  readonly of: 'words' | 'object';
  readonly quad: readonly [ReportPoint, ReportPoint, ReportPoint, ReportPoint];
};

/** One side's page on a sheet: drawn as a picture, its size as drawn in points, and its tints. */
export type CompareReportPage = {
  /** "Contract v1.pdf, page 3": above its column, and the figure's name. */
  readonly name: string;
  readonly picture: { readonly bytes: Uint8Array; readonly format: 'jpeg' | 'png' };
  readonly width: number;
  readonly height: number;
  readonly tints: readonly CompareReportTint[];
  /** A page added or removed, outlined in its side's colour. */
  readonly outlined: boolean;
};

/** A row of the view on its sheet: a side's page, or the words of its empty place. */
export type CompareReportSheet = {
  readonly heading: string;
  readonly left: CompareReportPage | string;
  readonly right: CompareReportPage | string;
};

export type CompareReport = {
  readonly title: string;
  /** The lines under the title: the two named, when, the summary, and any note. */
  readonly lines: readonly string[];
  readonly listHeading: string;
  /** Every difference named, as the list names it. */
  readonly list: readonly string[];
  readonly sheets: readonly CompareReportSheet[];
};

/** (default) A4 landscape, in points. */
export const REPORT_SHEET = { width: 841.89, height: 595.28 } as const;
/** (default) A sheet's margin and the gap between its columns, in points. */
const SHEET_MARGIN = 36;
const COLUMN_GAP = 24;
const LABEL_GAP = 6;
/** The tints' colours by side, and their fill, as the view's. */
const COLOURS = { left: COMPARE_TINT.deleted, right: COMPARE_TINT.inserted } as const;
const TINT_OPACITY = COMPARE_TINT.opacity;
const EMPTY_LINE = '#9aa0a6';

const GAP = { line: 4, list: 18, difference: 2 } as const;

// Where a sheet's pages stand: below its heading and the names, each in a column.
const LABEL_TOP = SHEET_MARGIN + SUMMARY_SIZES.heading * 1.35 + LABEL_GAP;
const PICTURE_TOP = LABEL_TOP + SUMMARY_SIZES.byline * 1.35 + LABEL_GAP;
const COLUMN = (REPORT_SHEET.width - 2 * SHEET_MARGIN - COLUMN_GAP) / 2;
const ROOM = REPORT_SHEET.height - SHEET_MARGIN - PICTURE_TOP;

/** The scale a page of `width` by `height` points is drawn at on a sheet, at most: fitted to its column. */
export const reportFitScale = (width: number, height: number): number =>
  Math.min(COLUMN / width, ROOM / height);

function summaryParts(report: CompareReport): SummaryPart[] {
  return [
    { role: 'H1', lines: [report.title], ...summaryStyle(SUMMARY_SIZES.title, true), gap: 0 },
    ...report.lines.map((line): SummaryPart => ({
      role: 'P',
      lines: [line],
      ...summaryStyle(SUMMARY_SIZES.count, false, SUMMARY_QUIET),
      gap: GAP.line,
    })),
    {
      role: 'H2',
      lines: [report.listHeading],
      ...summaryStyle(SUMMARY_SIZES.heading, true),
      gap: GAP.list,
      heading: true,
    },
    ...report.list.map((name): SummaryPart => ({
      role: 'P',
      lines: [name],
      ...summaryStyle(SUMMARY_SIZES.words, false),
      gap: GAP.difference,
    })),
  ];
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** `text` as fits `room` at `size`, cut with "…" where it does not. */
function fitted(text: string, room: number, size: number, measure: SummaryMeasure): string {
  if (measure(text, size, false) <= room) return text;
  let kept = '';
  for (const { segment } of graphemes.segment(text)) {
    if (measure(`${kept}${segment}…`, size, false) > room) break;
    kept += segment;
  }
  return `${kept}…`;
}

/** A sheet's items and tags, `page` its index among all the report's pages. */
type SheetLaid = { readonly page: LaidOutPage; readonly tags: LaidOutTag[] };

function sheetOf(sheet: CompareReportSheet, page: number, measure: SummaryMeasure): SheetLaid {
  const items: LaidOutItem[] = [];
  const tags: LaidOutTag[] = [];
  const add = (item: LaidOutItem): number => items.push(item) - 1;
  const text = (
    words: string,
    x: number,
    top: number,
    size: number,
    bold: boolean,
    colour: string,
  ) => {
    const width = measure(words, size, bold);
    return add({
      kind: 'text',
      x,
      baseline: top + size,
      width,
      text: words,
      face: bold ? SUMMARY_BOLD : SUMMARY_REGULAR,
      size,
      colour,
      ...(RIGHT_TO_LEFT.test(words) ? { rtl: true } : {}),
    });
  };

  const heading = text(
    sheet.heading,
    SHEET_MARGIN,
    SHEET_MARGIN,
    SUMMARY_SIZES.heading,
    true,
    SUMMARY_INK,
  );
  tags.push({ role: 'H2', kids: [{ item: [page, heading] }] });

  // The two pages fitted to their columns at one scale, so they read at the same size.
  const pages = [sheet.left, sheet.right].filter((side) => typeof side !== 'string');
  const scale = Math.min(...pages.map((side) => reportFitScale(side.width, side.height)));
  const tallest = Math.max(COLUMN * 0.5, ...pages.map((side) => side.height * scale));

  (['left', 'right'] as const).forEach((which, at) => {
    const side = sheet[which];
    const left = SHEET_MARGIN + at * (COLUMN + COLUMN_GAP);
    const colour = COLOURS[which];
    if (typeof side === 'string') {
      // The empty place: a dashed outline as tall as the page beside it, saying why.
      const [x1, y1, x2, y2] = [left, PICTURE_TOP, left + COLUMN, PICTURE_TOP + tallest];
      for (const [a, b, c, d] of [
        [x1, y1, x2, y1],
        [x2, y1, x2, y2],
        [x2, y2, x1, y2],
        [x1, y2, x1, y1],
      ] as const)
        add({
          kind: 'line',
          x1: a,
          y1: b,
          x2: c,
          y2: d,
          width: 1,
          colour: EMPTY_LINE,
          dash: 'dashed',
        });
      const words = measure(side, SUMMARY_SIZES.byline, false);
      const said = text(
        side,
        left + (COLUMN - words) / 2,
        PICTURE_TOP + tallest / 2 - SUMMARY_SIZES.byline / 2,
        SUMMARY_SIZES.byline,
        false,
        SUMMARY_QUIET,
      );
      tags.push({ role: 'P', kids: [{ item: [page, said] }] });
      return;
    }
    const label = text(
      fitted(side.name, COLUMN, SUMMARY_SIZES.byline, measure),
      left,
      LABEL_TOP,
      SUMMARY_SIZES.byline,
      false,
      SUMMARY_QUIET,
    );
    tags.push({ role: 'P', kids: [{ item: [page, label] }] });
    const width = side.width * scale;
    const height = side.height * scale;
    const x = left + (COLUMN - width) / 2;
    const y = PICTURE_TOP;
    const picture = add({ kind: 'picture', x, y, width, height, ...side.picture });
    tags.push({ role: 'Figure', alt: side.name, kids: [{ item: [page, picture] }] });
    const placed = ([px, py]: ReportPoint): ReportPoint => [x + px * scale, y + py * scale];
    for (const tint of side.tints) {
      const [ul, ur, ll, lr] = tint.quad.map(placed) as unknown as [
        ReportPoint,
        ReportPoint,
        ReportPoint,
        ReportPoint,
      ];
      if (tint.of === 'object') {
        for (const [a, b] of [
          [ul, ur],
          [ur, lr],
          [lr, ll],
          [ll, ul],
        ] as const)
          add({
            kind: 'line',
            x1: a[0],
            y1: a[1],
            x2: b[0],
            y2: b[1],
            width: 1.5,
            colour,
            dash: 'dashed',
          });
        continue;
      }
      const xs = [ul[0], ur[0], ll[0], lr[0]];
      const ys = [ul[1], ur[1], ll[1], lr[1]];
      const [minX, minY] = [Math.min(...xs), Math.min(...ys)];
      add({
        kind: 'box',
        x: minX,
        y: minY,
        width: Math.max(...xs) - minX,
        height: Math.max(...ys) - minY,
        colour,
        opacity: TINT_OPACITY,
      });
      // A deletion struck through its middle; an insertion underlined along its foot.
      const [from, to]: readonly [ReportPoint, ReportPoint] =
        which === 'left'
          ? [
              [(ul[0] + ll[0]) / 2, (ul[1] + ll[1]) / 2],
              [(ur[0] + lr[0]) / 2, (ur[1] + lr[1]) / 2],
            ]
          : [ll, lr];
      add({
        kind: 'line',
        x1: from[0],
        y1: from[1],
        x2: to[0],
        y2: to[1],
        width: 0.75,
        colour,
      });
    }
    if (side.outlined)
      for (const [a, b, c, d] of [
        [x, y, x + width, y],
        [x + width, y, x + width, y + height],
        [x + width, y + height, x, y + height],
        [x, y + height, x, y],
      ] as const)
        add({ kind: 'line', x1: a, y1: b, x2: c, y2: d, width: 2, colour });
  });
  return { page: { ...REPORT_SHEET, items }, tags };
}

/** The report laid out: its first pages, then its sheets past none of `PDF_COMPARE_REPORT_MAX_SHEETS`. */
export function compareReportPages(
  report: CompareReport,
  measure: SummaryMeasure,
): { pages: LaidOutPage[]; tags: LaidOutTag[]; outline: LaidOutHeading[] } {
  const summary = laidOutSummary(summaryParts(report), measure);
  const pages: LaidOutPage[] = [...summary.pages];
  const tags: LaidOutTag[] = [...summary.tags];
  const outline: LaidOutHeading[] = [...summary.outline];
  for (const sheet of report.sheets.slice(0, PDF_COMPARE_REPORT_MAX_SHEETS)) {
    const laid = sheetOf(sheet, pages.length, measure);
    outline.push({ title: sheet.heading, level: 1, page: pages.length, top: SHEET_MARGIN });
    pages.push(laid.page);
    tags.push(...laid.tags);
  }
  return { pages, tags, outline };
}

/**
 * The report as a PDF made `at`; `source` answers the mark faces' files. Sheets past
 * `PDF_COMPARE_REPORT_MAX_SHEETS` are left out (the caller says so in its lines). Refused where the mark faces or the
 * shaper do not load (`face`).
 */
export async function writeCompareReport(
  report: CompareReport,
  source: MarkFaceSource,
  at: Date = new Date(),
): Promise<LaidOutWritten> {
  const words = report.sheets.slice(0, PDF_COMPARE_REPORT_MAX_SHEETS).flatMap((sheet) => [
    { text: sheet.heading, bold: true },
    ...[sheet.left, sheet.right].map((side) => ({
      text: `${typeof side === 'string' ? side : side.name}…`,
      bold: false,
    })),
  ]);
  const measure = await loadSummaryMeasure(summaryParts(report), source, words);
  if (!measure) return { ok: false, refusal: 'face' };
  const { pages, outline, tags } = compareReportPages(report, measure);
  return writeLaidOutPages(
    {
      title: report.title,
      created: at,
      faces: SUMMARY_FACES,
      pages,
      outline,
      tags: [{ role: 'Sect', kids: tags }],
    },
    source,
  );
}
