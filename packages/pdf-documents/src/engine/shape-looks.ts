// A path's look in the reader's copy of a page (docs/specs/035-pdf-documents/objects.md "Shapes": Restyle): read as
// its outline's and inside's colours, its width, its line style and its opacity; and a restyle set on it as the path's
// own colours, width, dashes and opacity, which a rewrite writes into the page's content. Nothing here writes the file.
import { MarkDrawing } from '../mark-drawing';
import { ShapeLook, type ShapeRestyle } from '../shape-look';
import type { ReaderFile } from './reader-file';

// FPDF_FILLMODE_WINDING: the nonzero rule an inside newly filled is filled by.
const FILL_NONZERO = 2;
// The outline a path drawn with none is given, in points, where no width is set.
const OUTLINE_PT = 1;
// The most dashes read of a path: more is no pattern of the marks'.
const DASHES_MOST = 8;

/** Four channels of the reader's colour, 0 to 255 each; null where it gives none (a pattern). */
function colourOf(
  file: ReaderFile,
  object: number,
  at: number,
  stroke: boolean,
): [number, number, number, number] | null {
  const read = stroke ? file.p.FPDFPageObj_GetStrokeColor : file.p.FPDFPageObj_GetFillColor;
  if (!read(object, at, at + 4, at + 8, at + 12)) return null;
  return [0, 4, 8, 12].map((offset) => file.runtime.getValue(at + offset, 'i32') >>> 0) as [
    number,
    number,
    number,
    number,
  ];
}

/** How the path is drawn: its fill rule (0 for none) and whether it is stroked; null where the reader gives none. */
function drawModeOf(file: ReaderFile, object: number, at: number): [number, boolean] | null {
  if (!file.p.FPDFPath_GetDrawMode(object, at, at + 4)) return null;
  return [file.runtime.getValue(at, 'i32'), file.runtime.getValue(at + 4, 'i32') !== 0];
}

function widthOf(file: ReaderFile, object: number, at: number): number {
  return file.p.FPDFPageObj_GetStrokeWidth(object, at)
    ? file.held(file.runtime.getValue(at, 'float'))
    : 0;
}

function dashesOf(file: ReaderFile, object: number): number[] | null {
  const count = file.p.FPDFPageObj_GetDashCount(object);
  if (count <= 0) return [];
  if (count > DASHES_MOST) return null;
  const at = file.alloc(count * 4);
  try {
    if (!file.p.FPDFPageObj_GetDashArray(object, at, count)) return null;
    return Array.from({ length: count }, (_, step) =>
      file.held(file.runtime.getValue(at + step * 4, 'float')),
    );
  } finally {
    file.free(at);
  }
}

/** A path's look as the reader holds it; `at` 16 bytes of the reader's memory. Null where it is no path's. */
export function readShapeLook(file: ReaderFile, object: number, at: number): ShapeLook | null {
  const mode = drawModeOf(file, object, at);
  if (!mode) return null;
  const [fillRule, stroked] = mode;
  const stroke = stroked ? colourOf(file, object, at, true) : null;
  const fill = fillRule !== 0 ? colourOf(file, object, at, false) : null;
  const lineWidth = widthOf(file, object, at);
  const dashes = dashesOf(file, object);
  const lineStyle = dashes ? ShapeLook.styleOf(dashes, lineWidth) : undefined;
  const alpha = fill?.[3] ?? stroke?.[3] ?? 255;
  return {
    ...(stroke ? { stroke: ShapeLook.hex(stroke[0], stroke[1], stroke[2]) } : {}),
    ...(fillRule !== 0
      ? { fill: fill ? ShapeLook.hex(fill[0], fill[1], fill[2]) : 'pattern' }
      : {}),
    lineWidth,
    ...(lineStyle ? { lineStyle } : {}),
    opacity: Math.round((alpha / 255) * 100) / 100,
  };
}

/**
 * The restyle set on the path `object`: its colours, width, dashes and opacity, its outline or inside drawn or taken
 * away. Answers how far its outline now reaches past its middle line, in points; 0 where it is no path.
 */
export function restyleShape(file: ReaderFile, object: number, restyle: ShapeRestyle): number {
  const { p } = file;
  const at = file.alloc(16);
  try {
    const look = readShapeLook(file, object, at);
    if (!look) return 0;
    const [fillRule, stroked] = drawModeOf(file, object, at)!;
    const next = ShapeLook.restyled(look, restyle);
    const alpha = Math.round(next.opacity * 255);
    const outlined =
      restyle.stroke === 'none'
        ? false
        : stroked ||
          restyle.stroke !== undefined ||
          restyle.lineWidth !== undefined ||
          restyle.lineStyle !== undefined;
    const filled = restyle.fill === 'none' ? false : fillRule !== 0 || restyle.fill !== undefined;
    const width =
      restyle.lineWidth ?? (stroked || look.lineWidth > 0 ? look.lineWidth : OUTLINE_PT);
    if (outlined) {
      const [red, green, blue] = ShapeLook.channels(next.stroke ?? '#000000');
      p.FPDFPageObj_SetStrokeColor(object, red, green, blue, alpha);
      p.FPDFPageObj_SetStrokeWidth(object, width);
      if (restyle.lineStyle !== undefined) {
        const pattern = MarkDrawing.pattern(restyle.lineStyle, width);
        const dashes = file.alloc(Math.max(pattern.length, 1) * 4);
        try {
          const floats = new DataView(file.heap.buffer, dashes, Math.max(pattern.length, 1) * 4);
          pattern.forEach((step, index) => floats.setFloat32(index * 4, step, true));
          p.FPDFPageObj_SetDashArray(object, dashes, pattern.length, 0);
        } finally {
          file.free(dashes);
        }
      }
    }
    // A pattern stays a pattern unless a colour is picked; only a plain inside takes the opacity alone.
    if (filled && next.fill && next.fill !== 'pattern') {
      const [red, green, blue] = ShapeLook.channels(next.fill);
      p.FPDFPageObj_SetFillColor(object, red, green, blue, alpha);
    }
    p.FPDFPath_SetDrawMode(object, filled ? fillRule || FILL_NONZERO : 0, outlined);
    return outlined ? width / 2 : 0;
  } finally {
    file.free(at);
  }
}
