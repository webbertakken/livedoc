// The page breaks of a sheet's print as the break view draws them (docs/specs/029-sheets/files-and-print.md "Set
// Custom Page Breaks", D598): one seam between each two bands of a sheet's lines, custom where the sheet's breaks
// start that band, and where a dragged seam lands. Positions are the sheet's; offsets are sheet px at the print's
// scale from the first line the pages show. Pure.
import {
  colWidth,
  rowHeights,
  sheetPrintLayout,
  type PrintBreaks,
  type ResolvedPrint,
  type Workbook,
} from '@livedoc/sheets';

/** One axis's shown lines, in order, each its position and size in sheet px at the print's scale. */
export type BreakLine = { readonly at: number; readonly px: number };

/** A break between two bands: the line its band starts at, where it is drawn, and where it may go. */
export type BreakSeam = {
  /** The position of the line the band after it starts at. */
  readonly at: number;
  /** The position of the last line of the band before it. */
  readonly after: number;
  /** Its offset, in px at the print's scale. */
  readonly offset: number;
  /** A custom break starts the band; else the page ran out. */
  readonly custom: boolean;
  /** The first and last index into the lines it may start a band at: between the breaks on either side. */
  readonly least: number;
  readonly most: number;
};

/** The lines of `bands` with their sizes, in order. */
export function breakLines(
  bands: readonly (readonly number[])[],
  size: (at: number) => number,
): BreakLine[] {
  return bands.flat().map((at) => ({ at, px: size(at) }));
}

/** The seams between `bands`, custom where a position in `custom` starts the band (or a hidden line before it). */
export function breakSeams(
  bands: readonly (readonly number[])[],
  lines: readonly BreakLine[],
  custom: ReadonlySet<number>,
): BreakSeam[] {
  const index = new Map(lines.map((line, i) => [line.at, i]));
  const offsets: number[] = [0];
  for (const line of lines) offsets.push(offsets.at(-1)! + line.px);
  const out: BreakSeam[] = [];
  for (let b = 1; b < bands.length; b++) {
    const at = bands[b]![0]!;
    const before = bands[b - 1]!.at(-1)!;
    const i = index.get(at)!;
    const next = bands[b + 1];
    out.push({
      at,
      after: before,
      offset: offsets[i]!,
      custom: [...custom].some((p) => p > before && p <= at),
      least: index.get(bands[b - 1]![0]!)! + 1,
      most: next ? index.get(next[0]!)! - 1 : lines.length - 1,
    });
  }
  return out;
}

/** The index of the line whose leading edge is nearest `offset`, within the seam's room. */
export function nearestLine(
  lines: readonly BreakLine[],
  seam: Pick<BreakSeam, 'least' | 'most'>,
  offset: number,
): number {
  let edge = 0;
  let best = seam.least;
  let bestGap = Infinity;
  for (let i = 0; i <= seam.most; i++) {
    if (i >= seam.least && Math.abs(edge - offset) < bestGap) {
      best = i;
      bestGap = Math.abs(edge - offset);
    }
    edge += lines[i]!.px;
  }
  return best;
}

/**
 * The custom breaks, by id, with the seam's moved to the line at position `to`: the breaks that started its band
 * dropped, one at `to` added, in the sheet's order; ids no longer on the sheet left out.
 */
export function movedBreak(
  ids: readonly string[],
  custom: readonly string[],
  seam: Pick<BreakSeam, 'at' | 'after'>,
  to: number,
): string[] {
  const at = new Map(ids.map((id, p) => [id, p]));
  const kept = custom.filter((id) => {
    const p = at.get(id);
    return p !== undefined && !(p > seam.after && p <= seam.at);
  });
  const moved = ids[to];
  const out = new Set(moved === undefined ? kept : [...kept, moved]);
  return [...out].sort((a, b) => at.get(a)! - at.get(b)!);
}

/** One axis of the break view: its shown lines, its bands, its seams, and the repeated lines drawn once before them. */
export type BreakAxis = {
  readonly lines: readonly BreakLine[];
  readonly bands: readonly (readonly number[])[];
  readonly seams: readonly BreakSeam[];
  readonly repeat: readonly number[];
  /** The repeated lines' size, px at the print's scale. */
  readonly repeatPx: number;
};

/** A sheet's breaks as the view draws them, at the print's scale; null for a sheet not in the workbook. */
export type SheetBreaks = {
  readonly sheetId: string;
  readonly scale: number;
  readonly rows: BreakAxis;
  readonly cols: BreakAxis;
};

export function sheetBreaks(
  wb: Workbook,
  sheetId: string,
  resolved: ResolvedPrint,
  font: string,
  breaks: PrintBreaks,
): SheetBreaks | null {
  const sheet = wb.sheet(sheetId);
  const laid = sheetPrintLayout(wb, sheetId, resolved, { font, breaks, budget: Infinity });
  if (!sheet || !laid) return null;
  const { layout } = sheet;
  const heightOf = rowHeights(wb, sheetId, font);
  const first = laid.pages[0];
  const axis = (
    ids: readonly string[],
    bands: readonly (readonly number[])[],
    repeat: readonly number[],
    custom: readonly string[] | undefined,
    size: (id: string) => number,
  ): BreakAxis => {
    const px = (at: number) => size(ids[at]!) * laid.scale;
    const lines = breakLines(bands, px);
    const at = new Map(ids.map((id, p) => [id, p]));
    const starts = new Set((custom ?? []).flatMap((id) => (at.has(id) ? [at.get(id)!] : [])));
    return {
      lines,
      bands,
      seams: breakSeams(bands, lines, starts),
      repeat,
      repeatPx: repeat.reduce((sum, p) => sum + px(p), 0),
    };
  };
  return {
    sheetId,
    scale: laid.scale,
    rows: axis(layout.rows, laid.bands.rows, first?.repeatRows ?? [], breaks.rows, heightOf),
    cols: axis(layout.cols, laid.bands.cols, first?.repeatCols ?? [], breaks.cols, (id) =>
      colWidth(layout, id),
    ),
  };
}
