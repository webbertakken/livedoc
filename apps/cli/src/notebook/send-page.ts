// The page of a sent board, as SVG (docs/specs/020-import-export/remarkable-import.md "Notes on a board"): the api's
// drawing of the tab, set on the tablet's page so the page shows exactly the canvas rectangle its key names.
import { markup } from '@livedoc/icons/markup-tag';
import { SENT_PAGE_PIXELS, type CanvasRect } from '@livedoc/remarkable';

const NUMBER = String.raw`(-?[\d.]+(?:e-?\d+)?)`;
const VIEW_BOX = new RegExp(String.raw`\bviewBox="${NUMBER}\s+${NUMBER}\s+${NUMBER}\s+${NUMBER}"`);

/** The root `<svg>` element's opening tag. */
const rootOf = (svg: string) => /<svg\b[^>]*>/.exec(svg)?.[0] ?? '';

/** The canvas rectangle a drawing covers: its root's viewBox, in canvas px; null without one. */
export function drawingRect(svg: string): CanvasRect | null {
  const box = VIEW_BOX.exec(rootOf(svg));
  if (!box) return null;
  const [x, y, width, height] = box.slice(1).map(Number) as [number, number, number, number];
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

/**
 * The page: an SVG of the page's pixels showing `rect` of the canvas, its background the drawing's own (its first
 * filled shape, the renderer's paper; white without one), the drawing nested at its own place, untouched.
 */
export function pageSvg(svg: string, drawing: CanvasRect, rect: CanvasRect): string {
  const paper = /<rect\b[^>]*\bfill="([^"]*)"/.exec(svg)?.[1] ?? '#ffffff';
  const placed = svg.replace(/<svg\b/, markup`<svg x="${drawing.x}" y="${drawing.y}"`);
  const { x, y, width, height } = rect;
  return [
    markup`<svg xmlns="http://www.w3.org/2000/svg" width="${SENT_PAGE_PIXELS.width}" height="${SENT_PAGE_PIXELS.height}" viewBox="${x} ${y} ${width} ${height}">`,
    markup`<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${paper}"/>`,
    placed.replace(/^<\?xml[^>]*\?>\s*/, ''),
    '</svg>',
  ].join('\n');
}
