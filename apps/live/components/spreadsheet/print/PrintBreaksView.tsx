'use client';

// The break view of the print settings view (docs/specs/029-sheets/files-and-print.md "Set Custom Page Breaks", D598):
// the sheet at its print scale, its pages' cells tiled edge to edge and drawn as each nears the view, every page break
// a line across it, custom solid and automatic dashed. A break dragged, or moved a line at a time with the arrow keys,
// lands on the nearest row or column line between the breaks on either side and becomes custom there. The bar says
// Cancel, Reset Breaks and Confirm Breaks; Escape is Cancel.
import {
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Button } from '@livedoc/ui';
import { columnLetters, PX_PER_POINT, type PrintBreaks } from '@livedoc/sheets';
import {
  movedBreak,
  nearestLine,
  type BreakAxis,
  type BreakSeam,
  type SheetBreaks,
} from '@/lib/spreadsheet/print/print-breaks';
import type { DrawnPage } from '@/lib/spreadsheet/print/print-page-items';
import { PrintItemsSvg, useNearView } from './PrintPagePreview';

export const PRINT_BREAKS_TITLE = 'Set Custom Page Breaks';
// The paper is white in every theme: its break lines are fixed blues, 4.5:1 and 10:1 on white (WCAG 1.4.11).
const BREAK_COLOURS = {
  '--print-break': '#1a73e8',
  '--print-break-hot': '#0b3d91',
} as CSSProperties;
/** How far either side of a break's line takes the pointer, in px: a 24 px target (WCAG 2.5.8). */
const HANDLE_REACH_PX = 12;

/** One tile of the mosaic: a band of rows by a band of columns, drawn once it nears the view. */
function Tile({
  rows,
  cols,
  x,
  y,
  width,
  height,
  draw,
}: {
  readonly rows: readonly number[];
  readonly cols: readonly number[];
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly draw: (rows: readonly number[], cols: readonly number[]) => DrawnPage;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  const near = useNearView(box);
  const drawn = useMemo(
    () => (near ? fitted(draw(rows, cols), width, height) : null),
    [near, draw, rows, cols, width, height],
  );
  return (
    <div ref={box} className="absolute overflow-hidden" style={{ left: x, top: y, width, height }}>
      {drawn ? <PrintItemsSvg drawn={drawn} /> : null}
    </div>
  );
}

// A tile's drawing cut to its own size in points: its view box is the band, not the paper.
const fitted = (drawn: DrawnPage, width: number, height: number): DrawnPage => ({
  ...drawn,
  page: { ...drawn.page, width: width / PX_PER_POINT, height: height / PX_PER_POINT },
});

const sumPx = (axis: BreakAxis, band: readonly number[]) => {
  const at = new Set(band);
  return axis.lines.reduce((sum, line) => (at.has(line.at) ? sum + line.px : sum), 0);
};

type Dragging = { readonly axis: 'rows' | 'cols'; readonly seam: number; readonly index: number };

export function PrintBreaksView({
  breaks,
  laid,
  ids,
  draw,
  onBreaks,
  onCancel,
  onReset,
  onConfirm,
}: {
  /** The custom breaks drafted so far. */
  readonly breaks: PrintBreaks;
  readonly laid: SheetBreaks;
  /** The sheet's row and column ids, by position. */
  readonly ids: { readonly rows: readonly string[]; readonly cols: readonly string[] };
  readonly draw: (rows: readonly number[], cols: readonly number[]) => DrawnPage;
  readonly onBreaks: (next: PrintBreaks) => void;
  readonly onCancel: () => void;
  readonly onReset: () => void;
  readonly onConfirm: () => void;
}) {
  const mosaic = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState<Dragging | null>(null);
  const { rows, cols } = laid;
  const rowBands = [...(rows.repeat.length ? [rows.repeat] : []), ...rows.bands];
  const colBands = [...(cols.repeat.length ? [cols.repeat] : []), ...cols.bands];
  const heights = rowBands.map((band, i) =>
    i === 0 && rows.repeat.length ? rows.repeatPx : sumPx(rows, band),
  );
  const widths = colBands.map((band, i) =>
    i === 0 && cols.repeat.length ? cols.repeatPx : sumPx(cols, band),
  );
  const width = widths.reduce((a, b) => a + b, 0);
  const height = heights.reduce((a, b) => a + b, 0);

  const move = (axis: 'rows' | 'cols', seam: BreakSeam, index: number) => {
    const line = laid[axis].lines[index];
    if (!line || line.at === seam.at) return;
    onBreaks({ ...breaks, [axis]: movedBreak(ids[axis], breaks[axis] ?? [], seam, line.at) });
  };
  // The pointer's offset along an axis from the first body line, in px at the print's scale.
  const offsetOf = (axis: 'rows' | 'cols', event: ReactPointerEvent) => {
    const box = mosaic.current!.getBoundingClientRect();
    return axis === 'rows'
      ? event.clientY - box.top - rows.repeatPx
      : event.clientX - box.left - cols.repeatPx;
  };

  const handle = (axis: 'rows' | 'cols', seam: BreakSeam, i: number) => {
    const across = laid[axis];
    const dragged = dragging?.axis === axis && dragging.seam === i ? dragging : null;
    const offset =
      (dragged ? across.lines.slice(0, dragged.index).reduce((s, l) => s + l.px, 0) : seam.offset) +
      across.repeatPx;
    const name = (at: number) =>
      axis === 'rows' ? `row ${at + 1}` : `column ${columnLetters(at)}`;
    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
      const back = axis === 'rows' ? 'ArrowUp' : 'ArrowLeft';
      const on = axis === 'rows' ? 'ArrowDown' : 'ArrowRight';
      if (event.key !== back && event.key !== on) return;
      event.preventDefault();
      const index = across.lines.findIndex((line) => line.at === seam.at);
      const next = index + (event.key === on ? 1 : -1);
      if (next >= seam.least && next <= seam.most) move(axis, seam, next);
    };
    const rowsAxis = axis === 'rows';
    return (
      <div
        key={`${axis}-${i}`}
        role="separator"
        tabIndex={0}
        aria-orientation={rowsAxis ? 'horizontal' : 'vertical'}
        aria-label={`Page break before ${name(seam.at)}`}
        aria-valuemin={across.lines[seam.least]!.at + 1}
        aria-valuemax={across.lines[seam.most]!.at + 1}
        aria-valuenow={seam.at + 1}
        aria-valuetext={`${name(seam.at)}, ${seam.custom ? 'custom' : 'automatic'}`}
        data-print-break={axis}
        data-custom={seam.custom || undefined}
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          event.currentTarget.focus();
          const index = across.lines.findIndex((line) => line.at === seam.at);
          setDragging({ axis, seam: i, index });
        }}
        onPointerMove={(event) => {
          if (!dragged) return;
          const index = nearestLine(across.lines, seam, offsetOf(axis, event));
          if (index !== dragged.index) setDragging({ ...dragged, index });
        }}
        onPointerUp={() => {
          if (!dragged) return;
          setDragging(null);
          move(axis, seam, dragged.index);
        }}
        onPointerCancel={() => setDragging(null)}
        className={`group absolute z-10 flex touch-none items-center justify-center outline-none ${
          rowsAxis ? 'inset-x-0 cursor-row-resize' : 'inset-y-0 cursor-col-resize flex-col'
        }`}
        style={
          rowsAxis
            ? { top: offset - HANDLE_REACH_PX, height: HANDLE_REACH_PX * 2 }
            : { left: offset - HANDLE_REACH_PX, width: HANDLE_REACH_PX * 2 }
        }
      >
        <span
          aria-hidden="true"
          className={`block border-(--print-break) group-hover:border-(--print-break-hot) group-focus-visible:border-(--print-break-hot) ${
            rowsAxis
              ? 'w-full border-t-2 group-hover:border-t-4 group-focus-visible:border-t-4'
              : 'h-full border-l-2 group-hover:border-l-4 group-focus-visible:border-l-4'
          } ${seam.custom || dragged ? 'border-solid' : 'border-dashed'}`}
        />
      </div>
    );
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    onCancel();
  };
  let y = 0;
  const tiles = rowBands.flatMap((rowBand, r) => {
    const top = y;
    y += heights[r]!;
    let x = 0;
    return colBands.map((colBand, c) => {
      const left = x;
      x += widths[c]!;
      return (
        <Tile
          key={`${r}-${c}`}
          rows={rowBand}
          cols={colBand}
          x={left}
          y={top}
          width={widths[c]!}
          height={heights[r]!}
          draw={draw}
        />
      );
    });
  });
  return (
    <div className="flex min-h-0 flex-1 flex-col" onKeyDown={onKeyDown}>
      <div className="flex min-h-14 shrink-0 flex-wrap items-center gap-3 border-b border-(--office-line) px-4 py-2">
        <h2 className="min-w-0 flex-1 truncate text-name">{PRINT_BREAKS_TITLE}</h2>
        <Button size="sm" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" variant="secondary" onClick={onReset}>
          Reset Breaks
        </Button>
        <Button size="sm" variant="primary" onClick={onConfirm}>
          Confirm Breaks
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto bg-(--office-toolbar) p-6">
        <div
          ref={mosaic}
          data-print-breaks={laid.sheetId}
          className="relative bg-white shadow-md ring-1 ring-black/10"
          style={{ ...BREAK_COLOURS, width, height }}
        >
          {tiles}
          {rows.seams.map((seam, i) => handle('rows', seam, i))}
          {cols.seams.map((seam, i) => handle('cols', seam, i))}
        </div>
      </div>
    </div>
  );
}
