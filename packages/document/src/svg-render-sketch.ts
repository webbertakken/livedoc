// A sketched element in the SVG export (docs/specs/008-canvas/finish.md "Sketch"): the same drawing the canvas
// overlay paints (sketch-element.ts), placed at the element's position. Layers bottom to top: solid fill,
// pencil shading (the stroke colour, faint), outline, chrome. Marker's felt-tip body (marker-element.ts) goes the same
// way, its ink in see-through layers.
import { markup } from '@livedoc/icons/markup-tag';
import { finishSplitsFace, finishWobblesArt, resolveFinish, type Finish } from './finish';
import { defaultStrokeColor } from './colors';
import { handDrawnElementPaint } from './hand-drawn';
import { handDrawnInk } from './marker-face';
import type { BoxedElement, Element } from './index';
import { MARKER_DETAIL_PX, MARKER_INK_OPACITY, MARKER_STREAK_OPACITY } from './marker';
import type { MarkerDrawing } from './marker-element';
import { SHAPE_DETAIL_STROKE_PX } from './shape-geometry';
import { SKETCH_HATCH_OPACITY, type SketchDrawing } from './sketch-element';
import type { ExportShape } from './svg-render-describe';
import { r2, xmlEscape } from './svg-render-primitives';
import { markedGroup, replaceBlocks } from './svg-markup-blocks';
import { SKETCH_FACE_FILTER, svgSketchArtFilter, svgSketchFaceFilter } from './sketch-filters';

function svgSketchDrawing(
  at: { x: number; y: number },
  drawing: SketchDrawing,
  paint: BodyPaint,
): string {
  const fill = xmlEscape(paint.fill);
  const stroke = xmlEscape(paint.stroke);
  const dash = paint.dash ? markup` stroke-dasharray="${paint.dash}"` : '';
  const line = ' fill="none" stroke-linecap="round" stroke-linejoin="round"';
  const parts = [markup`<g transform="translate(${r2(at.x)} ${r2(at.y)})" data-finish="sketch">`];
  if (drawing.solid)
    parts.push(
      markup`<path d="${drawing.solid}" fill="${fill}"${drawing.solidEvenOdd ? ' fill-rule="evenodd"' : ''}/>`,
    );
  if (drawing.hatch)
    parts.push(
      markup`<path d="${drawing.hatch}" stroke="${stroke}" stroke-opacity="${SKETCH_HATCH_OPACITY}" stroke-width="${r2(Math.max(1, paint.strokePx / 2))}"${line}/>`,
    );
  if (drawing.strokes)
    parts.push(
      markup`<path d="${drawing.strokes}" stroke="${stroke}" stroke-width="${r2(paint.strokePx)}"${dash}${line}/>`,
    );
  if (drawing.details)
    parts.push(
      markup`<path d="${drawing.details}" stroke="${stroke}" stroke-width="${SHAPE_DETAIL_STROKE_PX}"${line}/>`,
    );
  parts.push('</g>');
  return parts.join('');
}

type BodyPaint = { fill: string; stroke: string; strokePx: number; dash: string | null };

// Marker's body, bottom to top: the solid fill, the colouring's two layers of streaks, the outline's two layers of
// ink, the chrome. Each layer is its own path at the ink's opacity, so a crossing between two pools darker.
function svgMarkerDrawing(
  at: { x: number; y: number },
  drawing: MarkerDrawing,
  paint: BodyPaint,
): string {
  const stroke = xmlEscape(paint.stroke);
  const dash = paint.dash ? markup` stroke-dasharray="${paint.dash}"` : '';
  const line = ' fill="none" stroke-linecap="round" stroke-linejoin="round"';
  const parts = [markup`<g transform="translate(${r2(at.x)} ${r2(at.y)})" data-finish="marker">`];
  if (drawing.solid)
    parts.push(
      markup`<path d="${drawing.solid}" fill="${xmlEscape(paint.fill)}"${drawing.solidEvenOdd ? ' fill-rule="evenodd"' : ''}/>`,
    );
  for (const d of drawing.streaks)
    if (d)
      parts.push(
        markup`<path d="${d}" stroke="${stroke}" stroke-opacity="${MARKER_STREAK_OPACITY}" stroke-width="${r2(drawing.nibPx)}"${line}/>`,
      );
  for (const d of drawing.ink)
    if (d)
      parts.push(
        markup`<path d="${d}" stroke="${stroke}" stroke-opacity="${MARKER_INK_OPACITY}" stroke-width="${r2(paint.strokePx)}"${dash}${line}/>`,
      );
  if (drawing.details)
    parts.push(
      markup`<path d="${drawing.details}" stroke="${stroke}" stroke-opacity="${MARKER_INK_OPACITY}" stroke-width="${MARKER_DETAIL_PX}"${line}/>`,
    );
  parts.push('</g>');
  return parts.join('');
}

/** A boxed element's hand-drawn body for the export (Sketch's or Marker's), or null when it is not drawn by hand
 *  (another finish, or a kind its finish leaves as drawn). */
export function svgSketchedBody(
  el: BoxedElement,
  shape: ExportShape,
  finish: Finish,
  // Something sits on this shape (sketch-backdrop.ts): a solid fill, never hatching.
  backdrop = false,
): string | null {
  if (
    shape.kind !== 'rect' &&
    shape.kind !== 'ellipse' &&
    shape.kind !== 'diamond' &&
    shape.kind !== 'image'
  )
    return null;
  // An image has no fill of its own to shade, and its edge takes its line colour or the default ink.
  const fill = shape.kind === 'image' ? 'none' : shape.fill;
  const line =
    shape.kind === 'image'
      ? ((el as { strokeColor?: string }).strokeColor ?? defaultStrokeColor(el))
      : shape.stroke;
  const paint = handDrawnElementPaint(el, finish, fill, backdrop);
  if (!paint) return null;
  const body = {
    fill,
    // A line too pale to read on its fill is drawn in a stronger shade (handDrawnInk), as on the canvas.
    stroke: handDrawnInk(line, fill),
    strokePx: paint.strokePx,
    dash: paint.dash,
  };
  const at = { x: el.x, y: el.y };
  return paint.drawing.pen === 'marker'
    ? svgMarkerDrawing(at, paint.drawing, body)
    : svgSketchDrawing(at, paint.drawing, body);
}

/** The wobbles' <defs> (the canvas's SketchFilterDefs): the icons' two passes and the faces' one, each only when an
 *  element on the tab draws through it; else empty. */
export function svgSketchArtDefs(elements: readonly Element[], tabFinish: unknown): string {
  const sketched = elements.filter(
    (el) => resolveFinish((el as { finish?: unknown }).finish, tabFinish) === 'sketch',
  ) as { type: string; shape?: string }[];
  const art = sketched.some((el) => finishWobblesArt(el));
  const faces = sketched.some((el) => finishSplitsFace(el));
  if (!art && !faces) return '';
  return `<defs>${art ? svgSketchArtFilter() : ''}${faces ? svgSketchFaceFilter() : ''}</defs>`;
}

// A sketched face (docs/specs/008-canvas/finish.md "Every other face is drawn by hand too") in the export: its ink
// through the wobble, its words crisp above it. Markup is split by tag, never parsed: a face is our own renderer's
// output, so its words are always <text> runs and its photos <image>s.
const WORDS = /<text\b[^>]*>[\s\S]*?<\/text>|<text\b[^>]*\/>/g;
const PHOTOS =
  /<image\b[^>]*\/>|<image\b[^>]*>[\s\S]*?<\/image>|<foreignObject\b[\s\S]*?<\/foreignObject>/g;
const INK_TAGS = /<(rect|circle|ellipse|path|line|polyline|polygon|use)\b/g;
const HAS_INK = /<(rect|circle|ellipse|path|line|polyline|polygon|use)\b/;
const HAS_WORDS = /<(text|image|foreignObject)\b/;
// Shapes that clip, mask or paint (never drawn themselves): hiding one would empty its clip, so they are kept whole.
const DEFINITIONS = ['clipPath', 'mask', 'defs', 'pattern', 'marker'] as const;
// The hand-drawn body (svgSketchDrawing) is already drawn by hand; it is drawn once, under the face, never wobbled.
const SKETCHED_BODY = 'data-finish="sketch"';

/** Every ink tag in `markup` hidden, leaving its words and photos; definitions untouched. */
function hideInk(markup: string): string {
  const kept: string[] = [];
  const held = replaceBlocks(markup, DEFINITIONS, (d) => `<!--lvd-def-${kept.push(d) - 1}-->`);
  return held
    .replace(INK_TAGS, '<$1 visibility="hidden"')
    .replace(/<!--lvd-def-(\d+)-->/g, (_, i: string) => kept[Number(i)]!);
}

/** A face's markup as two layers: the ink copy (words and photos taken out) through the wobble, then the words
 *  copy (every ink tag hidden) over it, so the words keep their place and stay sharp. A sketched body inside is
 *  drawn once, untouched, where it was: under a box's face, over a table's grid. */
export function svgSketchFace(drawn: string): string {
  const at = markedGroup(drawn, SKETCHED_BODY);
  const body = at ? drawn.slice(at[0], at[1]) : '';
  const face = at ? drawn.slice(0, at[0]) + drawn.slice(at[1]) : drawn;
  const ink = face.replace(WORDS, '').replace(PHOTOS, '');
  const inkLayer = HAS_INK.test(ink)
    ? markup`<g filter="url(#${SKETCH_FACE_FILTER.id})">${ink}</g>`
    : '';
  const wordsLayer = HAS_WORDS.test(face) ? hideInk(face) : '';
  const layers = inkLayer + wordsLayer;
  return body && !drawn.startsWith(body) ? layers + body : body + layers;
}
