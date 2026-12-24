// A Sheet element in an export, thumbnail or api image (docs/specs/029-sheets/sheet.md "Exports and images"):
// its header, column letters and row numbers, and the cells of the top-left
// window with their formats, from a render model the caller worked out with the sheets engine. The document
// package never imports the engine: the model's shape is restated here, structurally.
import { markup } from '@livedoc/icons/markup-tag';
import type { BoxedElement } from './index';
import { bestInk } from './colour-math';
import { type CanvasSurface } from './colors';
import { resolveFontStack } from './fonts';
import { planOwnColoursOf, planPalette } from './plan-palette';
import { r2, xmlEscape } from './svg-render-primitives';
import { wrapLines } from './svg-render-face-kit';

type Shape = BoxedElement & { type: 'shape' };

type RenderBorder = { w: 1 | 2 | 3; s: 'solid' | 'dashed' | 'dotted' | 'double'; c: string };

// @livedoc/sheets SheetRenderModel (engine/render.ts), restated.
export type SheetRenderModel = {
  title: string;
  colWidths: number[];
  rowHeights: number[];
  colLabels: string[];
  rowLabels: string[];
  frozenRows: number;
  frozenCols: number;
  cells: {
    r: number;
    c: number;
    text: string;
    // The text as drawn when it takes more than one line: wrapped, or broken at its line breaks, by the engine that
    // sized its row (docs/specs/029-sheets/sheet.md "Row height").
    lines?: readonly string[];
    align: 'l' | 'c' | 'r';
    valign: 't' | 'm' | 'b';
    error?: true;
    // A number, a date or a time: drawn in tabular figures, as the grid draws it (sheet.md "The grid").
    numeric?: true;
    bold?: true;
    italic?: true;
    underline?: true;
    strike?: true;
    color?: string;
    fill?: string;
    font?: string;
    size?: number;
    wrap?: 'o' | 'w' | 'c';
    // Turned text (docs/specs/029-sheets/formatting.md "Alignment, wrapping, rotation"): its angle, counterclockwise,
    // and the box it turns to, placed by the cell's alignment.
    turn?: { deg: number; w: number; h: number };
    rowSpan?: number;
    colSpan?: number;
    borders?: { t?: RenderBorder; r?: RenderBorder; b?: RenderBorder; l?: RenderBorder };
    chip?: { color?: string };
    arrow?: true;
    link?: string;
    spark?: readonly SparkShape[];
    // A gallery picture the cell shows: drawn by the caller as an image element over the Sheet, never here.
    picture?: { id: string; alt?: string };
  }[];
  // The font the cells were measured in, which a cell with no font of its own is drawn in (sheet.md "Row height").
  font?: string;
  // The sheet's look (Sheet Settings): gridlines and headers left out.
  hideGrid?: true;
  hideHeaders?: true;
};

// A SPARKLINE's shapes, in its cell's box (the sheets engine's SparkShape, charts.md "Sparklines").
type SparkShape =
  | { readonly k: 'path'; readonly d: string; readonly paint: string; readonly width: number }
  | {
      readonly k: 'rect';
      readonly x: number;
      readonly y: number;
      readonly w: number;
      readonly h: number;
      readonly paint: string;
      readonly opacity?: number;
    };

const FONT = 'system-ui, sans-serif';
export const SHEET_HEADER_H = 40;
export const SHEET_COL_HEAD_H = 22;
export const SHEET_ROW_HEAD_W = 46;
const PAD = 12;
const CELL_PAD = 4;
const ERROR_INK = '#dc2626';
// A dropdown chip as the editor draws it (sheet-rule-draw.tsx): inset from the cell's left, its text's room and its
// arrow's, a little shorter than the row.
const CHIP_INSET = 6;
const CHIP_TEXT_ROOM = 24;
const CHIP_ARROW = 16;
// An average glyph's advance, as a share of the font size, to size a chip to its text without measuring.
const GLYPH_EM = 0.56;
// A line's height in font sizes, as the editor draws a cell's text and the engine measures it.
const LINE_HEIGHT_EM = 1.3;

// A dropdown's chevron's stroke width, in px.
export const SHEET_CHEVRON_WIDTH = 1.5;
// How far a chevron's centre sits from the right of its chip or cell, in px.
export const SHEET_CHEVRON_FROM_RIGHT = 10;

/** A dropdown's chevron, pointing down, centred at (cx, cy): its three points. */
export function sheetChevronPoints(cx: number, cy: number): [number, number][] {
  return [
    [cx - 3.5, cy - 1.5],
    [cx, cy + 2],
    [cx + 3.5, cy - 1.5],
  ];
}

function chevron(cx: number, cy: number, ink: string): string {
  const points = sheetChevronPoints(cx, cy).map(([x, y]) => `${r2(x)} ${r2(y)}`);
  return markup`<path d="M${points.join(' L')}" fill="none" stroke="${ink}" stroke-width="${SHEET_CHEVRON_WIDTH}" stroke-linecap="round" stroke-linejoin="round" opacity="0.8"/>`;
}

/** A dropdown chip in its cell's box: the pill, its fill, its text's ink when the fill is its own, where the text
 *  starts and where its chevron sits. The pill is sized to the text by an average glyph, without measuring. */
export function sheetChipPlace(
  cell: {
    readonly text: string;
    readonly size?: number;
    readonly chip: { readonly color?: string };
  },
  box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  column: string,
): {
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  ink?: string;
  textX: number;
  chevron: { cx: number; cy: number };
} {
  const size = cell.size ? Math.round((cell.size * 4) / 3) : 13;
  const h = Math.min(box.h - 4, Math.round(size * 1.3) + 6);
  const w = Math.min(
    box.w - CHIP_INSET * 2,
    Math.max(
      CHIP_ARROW + 8,
      cell.text.length * size * GLYPH_EM * 1.1 + CHIP_TEXT_ROOM + CHIP_ARROW,
    ),
  );
  const fill = cell.chip.color ?? column;
  const y = box.y + (box.h - h) / 2;
  const x = box.x + CHIP_INSET;
  return {
    x,
    y,
    w,
    h,
    fill,
    ...(cell.chip.color ? { ink: bestInk(fill, '#1f2937', '#ffffff') } : {}),
    textX: x + 8,
    chevron: { cx: x + w - SHEET_CHEVRON_FROM_RIGHT, cy: y + h / 2 },
  };
}

function dash(s: RenderBorder['s'], w: number): string {
  return s === 'dashed'
    ? markup` stroke-dasharray="${w * 3} ${w * 2}"`
    : s === 'dotted'
      ? markup` stroke-dasharray="${w} ${w * 1.5}"`
      : '';
}

function line(x1: number, y1: number, x2: number, y2: number, b: RenderBorder): string {
  // A double: two 1 px lines, a pixel either side of where one runs (formatting.md "Borders").
  if (b.s === 'double') {
    const [dx, dy] = y1 === y2 ? [0, 1] : [1, 0];
    const thin: RenderBorder = { ...b, w: 1, s: 'solid' };
    return (
      line(x1 - dx, y1 - dy, x2 - dx, y2 - dy, thin) +
      line(x1 + dx, y1 + dy, x2 + dx, y2 + dy, thin)
    );
  }
  return markup`<line x1="${r2(x1)}" y1="${r2(y1)}" x2="${r2(x2)}" y2="${r2(y2)}" stroke="${b.c}" stroke-width="${b.w}"${dash(b.s, b.w)}/>`;
}

export function svgPlanSheet(
  el: Shape,
  model: SheetRenderModel | undefined,
  surface: CanvasSurface,
): string {
  const p = planPalette(surface, planOwnColoursOf(el));
  const { x, y, width: w, height: h } = el;
  const id = `ps-${el.id.replace(/[^A-Za-z0-9_-]/g, '')}`;
  let out = markup`<clipPath id="${id}"><rect x="${r2(x)}" y="${r2(y)}" width="${r2(w)}" height="${r2(h)}" rx="12"/></clipPath>`;
  out += markup`<g clip-path="url(#${id})">`;
  out += markup`<rect x="${r2(x)}" y="${r2(y)}" width="${r2(w)}" height="${r2(h)}" fill="${p.surface}"/>`;
  const title = model?.title ?? 'Sheet';
  out += markup`<text x="${r2(x + PAD)}" y="${r2(y + SHEET_HEADER_H / 2 + 5)}" font-size="14" font-weight="600" fill="${p.text}">${xmlEscape(
    wrapLines(title, w - PAD * 2, 14, 1)[0] ?? '',
  )}</text>`;
  // A sheet that hides its row numbers and column letters (Sheet Settings) starts its cells at the edge.
  const heads = !model?.hideHeaders;
  const headW = heads ? SHEET_ROW_HEAD_W : 0;
  const headH = heads ? SHEET_COL_HEAD_H : 0;
  const gx = x + headW;
  const gy = y + SHEET_HEADER_H + headH;
  if (heads) {
    out += markup`<rect x="${r2(x)}" y="${r2(y + SHEET_HEADER_H)}" width="${r2(w)}" height="${SHEET_COL_HEAD_H}" fill="${p.column}"/>`;
    out += markup`<rect x="${r2(x)}" y="${r2(y + SHEET_HEADER_H)}" width="${SHEET_ROW_HEAD_W}" height="${r2(h - SHEET_HEADER_H)}" fill="${p.column}"/>`;
  }
  if (!model)
    return markup`<g font-family="${FONT}">${out}</g></g><rect x="${r2(x)}" y="${r2(y)}" width="${r2(w)}" height="${r2(h)}" rx="12" fill="none" stroke="${p.border}"/>`;
  const xs = [gx];
  for (const cw of model.colWidths) xs.push(xs[xs.length - 1]! + cw);
  const ys = [gy];
  for (const rh of model.rowHeights) ys.push(ys[ys.length - 1]! + rh);
  // Headers and grid lines, unless the sheet hides them.
  if (heads)
    model.colLabels.forEach((label, i) => {
      out += markup`<text x="${r2((xs[i]! + xs[i + 1]!) / 2)}" y="${r2(y + SHEET_HEADER_H + 15)}" font-size="11" fill="${p.muted}" text-anchor="middle">${label}</text>`;
    });
  if (heads)
    model.rowLabels.forEach((label, i) => {
      out += markup`<text x="${r2(x + SHEET_ROW_HEAD_W - 6)}" y="${r2((ys[i]! + ys[i + 1]!) / 2 + 4)}" font-size="11" fill="${p.muted}" text-anchor="end">${label}</text>`;
    });
  const right = Math.min(xs[xs.length - 1]!, x + w);
  const bottom = Math.min(ys[ys.length - 1]!, y + h);
  if (!model.hideGrid)
    for (const gxi of xs)
      out += markup`<line x1="${r2(gxi)}" y1="${r2(y + SHEET_HEADER_H)}" x2="${r2(gxi)}" y2="${r2(bottom)}" stroke="${p.cardBorder}" stroke-width="1"/>`;
  if (!model.hideGrid)
    for (const gyi of ys)
      out += markup`<line x1="${r2(x)}" y1="${r2(gyi)}" x2="${r2(right)}" y2="${r2(gyi)}" stroke="${p.cardBorder}" stroke-width="1"/>`;
  if (model.frozenRows > 0)
    out += markup`<line x1="${r2(x)}" y1="${r2(ys[model.frozenRows]!)}" x2="${r2(right)}" y2="${r2(ys[model.frozenRows]!)}" stroke="${p.border}" stroke-width="2"/>`;
  if (model.frozenCols > 0)
    out += markup`<line x1="${r2(xs[model.frozenCols]!)}" y1="${r2(y + SHEET_HEADER_H)}" x2="${r2(xs[model.frozenCols]!)}" y2="${r2(bottom)}" stroke="${p.border}" stroke-width="2"/>`;
  // Cells: fills, then text, then borders on top.
  for (const cell of model.cells) {
    const cx = xs[cell.c]!;
    const cy = ys[cell.r]!;
    const cw = (xs[Math.min(cell.c + (cell.colSpan ?? 1), xs.length - 1)] ?? cx) - cx;
    const ch = (ys[Math.min(cell.r + (cell.rowSpan ?? 1), ys.length - 1)] ?? cy) - cy;
    if (cell.fill || cell.colSpan || cell.rowSpan)
      out += markup`<rect x="${r2(cx + 0.5)}" y="${r2(cy + 0.5)}" width="${r2(Math.max(0, cw - 1))}" height="${r2(Math.max(0, ch - 1))}" fill="${cell.fill ?? p.surface}"/>`;
    if (cell.spark) out += sheetSparkSvg(cell.spark, cx, cy, p.focus, p.muted);
    // A link takes the sheet's accent unless the cell has its own text colour (formulas.md "Text").
    let ink = cell.error ? ERROR_INK : (cell.color ?? (cell.link ? p.focus : p.text));
    let textX: number | null = null;
    if (cell.chip && cell.text) {
      // The value on a pill in its option's colour (the sheet's column tint without one), its ink black or white.
      const chip = sheetChipPlace(
        { ...cell, chip: cell.chip },
        { x: cx, y: cy, w: cw, h: ch },
        p.column,
      );
      if (chip.ink) ink = chip.ink;
      out += markup`<rect x="${r2(chip.x)}" y="${r2(chip.y)}" width="${r2(chip.w)}" height="${r2(chip.h)}" rx="${r2(chip.h / 2)}" fill="${chip.fill}"/>`;
      out += chevron(chip.chevron.cx, chip.chevron.cy, ink);
      textX = chip.textX;
    }
    if (cell.arrow) out += chevron(cx + cw - SHEET_CHEVRON_FROM_RIGHT, cy + ch / 2, p.muted);
    if (cell.text) {
      const size = cell.size ? Math.round((cell.size * 4) / 3) : 13;
      // Turned text is placed as the box it turns to, by the cell's alignment, and turned about that box's centre.
      const turn = textX === null ? cell.turn : undefined;
      const turnX = turn
        ? cell.align === 'r'
          ? cx + cw - CELL_PAD - turn.w / 2
          : cell.align === 'c'
            ? cx + cw / 2
            : cx + CELL_PAD + turn.w / 2
        : 0;
      const turnY = turn
        ? cell.valign === 't'
          ? cy + CELL_PAD + turn.h / 2
          : cell.valign === 'b'
            ? cy + ch - CELL_PAD - turn.h / 2
            : cy + ch / 2
        : 0;
      const tx = turn
        ? turnX
        : (textX ??
          (cell.align === 'r'
            ? cx + cw - CELL_PAD - (cell.arrow ? CHIP_ARROW : 0)
            : cell.align === 'c'
              ? cx + cw / 2
              : cx + CELL_PAD));
      const ty = turn
        ? turnY + size / 3
        : cell.valign === 't'
          ? cy + size + 2
          : cell.valign === 'm'
            ? cy + ch / 2 + size / 3
            : cy + ch - 6;
      const anchor = turn
        ? ' text-anchor="middle"'
        : textX !== null
          ? ''
          : cell.align === 'r'
            ? ' text-anchor="end"'
            : cell.align === 'c'
              ? ' text-anchor="middle"'
              : '';
      const deco = [cell.underline ? 'underline' : '', cell.strike ? 'line-through' : '']
        .filter(Boolean)
        .join(' ');
      // A cell's own font, else the one its sheet was measured in (an id the editor no longer offers draws in that).
      const stack = resolveFontStack(cell.font) ?? resolveFontStack(model.font);
      const face = stack ? markup` font-family="${xmlEscape(stack)}"` : '';
      const clip = `${id}-${cell.r}-${cell.c}`;
      out += markup`<clipPath id="${clip}"><rect x="${r2(cx)}" y="${r2(cy)}" width="${r2(cell.wrap === 'o' || !cell.wrap ? Math.max(cw, right - cx) : cw)}" height="${r2(ch)}"/></clipPath>`;
      // Several lines: each a tspan, the block placed as one line is (top, middle or bottom of the cell).
      const lines = textX === null && cell.lines && cell.lines.length > 1 ? cell.lines : null;
      const lineH = Math.round(size * LINE_HEIGHT_EM);
      const rise = lines ? (lines.length - 1) * lineH : 0;
      const firstY =
        cell.valign === 't' && !turn ? ty : cell.valign === 'm' || turn ? ty - rise / 2 : ty - rise;
      const body = lines
        ? lines
            .map(
              (line, i) =>
                markup`<tspan x="${r2(tx)}" y="${r2(firstY + i * lineH)}">${xmlEscape(line)}</tspan>`,
            )
            .join('')
        : xmlEscape(cell.text.split('\n')[0]!);
      // Measured text is placed by its font's own widths: a browser that snaps each character to whole px draws a
      // line wider than the room it was broken for.
      const precise = lines || cell.wrap === 'w' ? ' text-rendering="geometricPrecision"' : '';
      const figures = cell.numeric ? ' font-variant-numeric="tabular-nums"' : '';
      const turned = turn
        ? markup` transform="rotate(${r2(-turn.deg)} ${r2(turnX)} ${r2(turnY)})"`
        : '';
      // A turned text's clip stays the cell's: on a group round it, which the turn does not move.
      const clipped = turn ? '' : markup` clip-path="url(#${clip})"`;
      const text = markup`<text${clipped}${turned} x="${r2(tx)}" y="${r2(ty)}" font-size="${size}"${face}${cell.bold ? ' font-weight="700"' : ''}${
        cell.italic ? ' font-style="italic"' : ''
      }${deco ? markup` text-decoration="${deco}"` : ''} fill="${ink}"${anchor}${precise}${figures}>${body}</text>`;
      // A link stays one in an SVG export: its target was allow-listed (safeHyperlink), and is escaped like all text.
      const drawn = cell.link
        ? markup`<a href="${xmlEscape(cell.link)}" target="_blank" rel="noopener noreferrer">${text}</a>`
        : text;
      out += turn ? markup`<g clip-path="url(#${clip})">${drawn}</g>` : drawn;
    }
    const b = cell.borders;
    if (b?.t) out += line(cx, cy, cx + cw, cy, b.t);
    if (b?.b) out += line(cx, cy + ch, cx + cw, cy + ch, b.b);
    if (b?.l) out += line(cx, cy, cx, cy + ch, b.l);
    if (b?.r) out += line(cx + cw, cy, cx + cw, cy + ch, b.r);
  }
  out += '</g>';
  out += markup`<rect x="${r2(x)}" y="${r2(y)}" width="${r2(w)}" height="${r2(h)}" rx="12" fill="none" stroke="${p.border}"/>`;
  return markup`<g font-family="${FONT}">${out}</g>`;
}

// A sparkline in its cell at (x, y): the paint tokens take the sheet's accent and muted ink; colours are escaped.
export function sheetSparkSvg(
  shapes: readonly SparkShape[],
  x: number,
  y: number,
  accent: string,
  muted: string,
): string {
  const paint = (token: string) =>
    xmlEscape(token === '@accent' ? accent : token === '@muted' ? muted : token);
  let out = markup`<g transform="translate(${r2(x)} ${r2(y)})">`;
  for (const s of shapes)
    out +=
      s.k === 'path'
        ? markup`<path d="${xmlEscape(s.d)}" fill="none" stroke="${paint(s.paint)}" stroke-width="${s.width}" stroke-linejoin="round" stroke-linecap="round"/>`
        : markup`<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" fill="${paint(s.paint)}"${s.opacity === undefined ? '' : markup` fill-opacity="${s.opacity}"`}/>`;
  return `${out}</g>`;
}
