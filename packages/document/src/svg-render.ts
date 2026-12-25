// Headless SVG renderer for a tab's elements (docs/specs/015-api/mcp-server.md §5). Extracted from the
// editor's export pipeline (apps/live/lib/export-tab.ts) so the SAME element
// drawing serves both the in-app SVG/PNG export AND the MCP worker's inline
// render — one renderer, two callers, no DOM. The per-element drawers
// (svgBoxed / svgArrow / labels) and their pure helpers live here; the in-app
// export keeps only its isometric + backdrop-pattern orchestration on top.
//
// Text measurement degrades to a char-width estimate when there's no DOM
// (Workers / jsdom), so wrapping still works headless.

import { MarkupTooLargeError, markup, markupWithin } from '@livedoc/icons/markup-tag';
import type { Item, ItemTypeDef } from '@livedoc/items';
import { svgPlanSheet, type SheetRenderModel } from './svg-render-plan-sheet';
import { svgPlanBoard, svgPlanCard, svgPlanView } from './svg-render-plan';
import { svgTabWindow, type ResolveTabWindow } from './tab-window';
import {
  hasShapeSilhouette,
  scaledPolygonPoints,
  svgChecklistShape,
  svgLaneGutter,
  svgBrowserChrome,
  svgLegendShape,
  svgCodeBlockShape,
  svgFreehandShape,
  svgPathElementShape,
  svgShapeSilhouette,
} from './svg-render-shapes';
import { MIND_NODE_RADIUS_PX, cornerRadiusPx } from './border-style';
import {
  finishCornerFallbackPx,
  faceFinishOf,
  finishWobblesArt,
  isHandDrawn,
  resolveFinish,
  type Finish,
} from './finish';
import { svgSketchArtDefs, svgSketchedBody, svgSketchFace } from './svg-render-sketch';
import { SKETCH_ART_FILTER_ID } from './sketch-filters';
import { svgMarkerFace, svgProfessionalFace } from './svg-render-face-finish';
import { sketchBackdropIds } from './sketch-backdrop';
import { acceptsInlineIcon, canvasSurface } from './colors';
import { inlineIconLayout } from './svg-render-inline-icon';
import { svgIconShape, svgImageShape } from './svg-render-image-icon';
import { DIAMOND_POINTS } from './shape-geometry';
import { svgTableShape } from './svg-render-table';
import { withMindNumberLabels } from './mind-map-view';
import { mindHaloRoots, svgMindHalo } from './mind-halo';
// Which body an element draws, and the list of kinds that have one (docs/specs/020-import-export/export-fidelity.md).
import { shapeHasBespokeBody, svgElementBody } from './svg-render-body';
import { svgPageFold } from './svg-render-page';
import { svgHeroCaption } from './svg-render-web';
import { defaultStrokeColor, defaultTextColor, SELF_PAINTING_SHAPES } from './colors';
// Text/number primitives shared with the per-element emitters — re-exported
// below so existing importers of this module keep resolving.
import { labelMeasure, r2, wrapLabel, xmlEscape } from './svg-render-primitives';
import { svgCandidateContexts, withContextReach } from './svg-render-contexts';
import { svgPivotalTapes } from './svg-render-structure';

export {
  estimatedLabelMeasure,
  fontSizeFor,
  LABEL_ESTIMATE_CHAR_EM,
  LABEL_LINE_HEIGHT,
  labelMaxWidth,
  labelMeasure,
  LABEL_SHRINK_MIN_PX,
  r2,
  shrinkLabelPx,
  wrapLabel,
  xmlEscape,
} from './svg-render-primitives';
import { svgRichWrappedLabel, svgWrappedLabel } from './svg-render-labels';
import { svgWordmarkLabel } from './svg-render-wordmark';
import { hasWordmarkType } from './wordmark';

export {
  EXPORT_DEFAULT_FONT,
  BLANK_LINE,
  svgFontFamilyAttr,
  svgRichWrappedLabel,
  svgWrappedLabel,
  wrapExportRuns,
  type ExportLabel,
  type ExportRun,
} from './svg-render-labels';
import { svgArrow } from './svg-render-arrows';
import { arrowLabelFontStack } from './arrow-label-layout';
import { arrowLabelPass } from './arrow-label-layout';
import { contentBounds } from './content-bounds';

export { svgArrow, svgArrowhead } from './svg-render-arrows';
export type { ArrowLineMotion } from './svg-render-arrows';
import type { BoxedElement, Element, ShapeElement, Tab } from './index';
import { layerBands, layerOpacityOf, visibleLayerElements } from './layers';
// Element drop shadows (docs/specs/008-canvas/element-shadows.md): gate + deterministic filter defs.
import { shadowFilterId, supportsShadow, svgShadowFilterDef } from './shadow';

// The export descriptor layer (constants, ExportShape / resolver types,
// describeBoxedExport) lives in svg-render-describe.ts; re-exported so
// existing importers of this module keep resolving.
export {
  describeBoxedExport,
  drawsStandardLabel,
  labelRoom,
  EXPORT_BG,
  EXPORT_IMAGE_FILL,
  EXPORT_IMAGE_STROKE,
  EXPORT_PADDING,
  exportFontFamily,
  exportFontIds,
  type BoxedExportOptions,
  type ExportIconArt,
  type ExportShape,
  type ExportStickerArt,
  type ResolveEmojiArt,
  type ResolveIconArt,
  type ResolveImageHref,
  type ResolvePlanArt,
  type ResolveStickerArt,
} from './svg-render-describe';
import {
  describeBoxedExport,
  EXPORT_BG,
  EXPORT_IMAGE_FILL,
  EXPORT_IMAGE_STROKE,
  EXPORT_PADDING,
  exportFontFamily,
  exportFontIds,
  finishOf,
  type BoxedExportOptions,
  type ResolveEmojiArt,
  type ResolveIconArt,
  type ResolveImageHref,
  type ResolvePlanArt,
  type ResolveStickerArt,
} from './svg-render-describe';
import { selfLabelled } from './self-labelled';
// Typefaces (docs/specs/004-interface-design/fonts.md): an export paints the face the canvas painted, and
// declares the ones it used so the file stands on its own.
import { googleFontsHref } from './fonts';
import { getBuiltInTheme } from './themes';
import { themeChartPalette } from './theme-presets';
import { borderedRect, borderOf, strokeAttrs } from './svg-render-border';
import { resolvedAccentEdge, svgAccentEdge } from './accent-edge';
import { resolveStockColours } from './stock-colours';
import { isPersonNode } from './person-node';
import { rotationOf } from './rotation';
import { tagColoursOf, withTagAccent } from './tag-colours';

// Resolve a boxed element to its export descriptor: branch decision + resolved
// colours + label, using the SAME element-type defaults the editor renders so
// a theme-deferring element exports with its rendered look.

export { svgIconShape } from './svg-render-image-icon';

/** A mind node's drawn corner: its own radius, else the soft default, never past a pill. */
function mindNodeCornerPx(el: ShapeElement, finish: Finish): number {
  return Math.min(
    cornerRadiusPx(
      el.borderRadius,
      el.width,
      el.height,
      finishCornerFallbackPx(MIND_NODE_RADIUS_PX, finish),
    ),
    Math.min(el.width, el.height) / 2,
  );
}

export function svgBoxed(source: BoxedElement, opts: BoxedExportOptions = {}): string {
  const out = svgBoxedFinished(source, opts);
  if (!opts.mindHalo || source.type !== 'shape' || source.shape !== 'mind-node') return out;
  // A root's halo (docs/specs/009-elements/mind-node.md "The root's halo"): under the node, inside its turn and
  // opacity, and outside the finish's hand, as the canvas draws it.
  const surface = opts.surface ?? 'light';
  const el = resolveStockColours(source, surface);
  const { shape } = describeBoxedExport(el, opts);
  const finish = resolveFinish(finishOf(source), opts.tabFinish);
  const stroke = 'stroke' in shape ? shape.stroke : defaultStrokeColor(el, surface);
  const halo = svgMindHalo(source, mindNodeCornerPx(source, finish), surface, finish, stroke);
  const open = out.indexOf('>') + 1;
  return out.slice(0, open) + halo + out.slice(open);
}

function svgBoxedFinished(source: BoxedElement, opts: BoxedExportOptions): string {
  // Every word on the element in its face, so a face that writes its own (a panel's rows, a button) wears the tab's
  // font and finish as on the canvas; a word that names its own face keeps it.
  const face = exportFontFamily(source, opts.tabFont, opts.tabFinish);
  const drawn = svgBoxedFace(source, opts);
  const out = face ? drawn.replace(/^<g/, markup`<g font-family="${xmlEscape(face)}"`) : drawn;
  // A tab window shows another tab in that tab's own finish: only its frame follows this one.
  if (source.type === 'shape' && source.shape === 'tab-window') return out;
  const finish = faceFinishOf(source, resolveFinish(finishOf(source), opts.tabFinish));
  const open = out.indexOf('>') + 1;
  const close = out.lastIndexOf('</g>');
  const inner = out.slice(open, close);
  // Under Sketch a face is drawn by hand, its words crisp (docs/specs/008-canvas/finish.md "Every other face is
  // drawn by hand too"); under Professional its rectangles go square and its lines thin ("Faces").
  if (finish === 'sketch')
    return (
      out.slice(0, open) +
      svgSketchFace(
        svgMarkerFace(inner, source.id, { width: source.width, height: source.height }, 'pencil'),
      ) +
      out.slice(close)
    );
  if (finish === 'professional')
    return out.slice(0, open) + svgProfessionalFace(inner) + out.slice(close);
  // Under Marker its frames and shapes are drawn in marker ("Faces: frames and shapes").
  if (finish === 'marker')
    return (
      out.slice(0, open) +
      svgMarkerFace(inner, source.id, { width: source.width, height: source.height }) +
      out.slice(close)
    );
  return out;
}

function svgBoxedFace(source: BoxedElement, opts: BoxedExportOptions): string {
  const surface = opts.surface ?? 'light';
  // A stock colour stored by name is drawn in its version for this page.
  // A card under the tab's tag colours renders their accent edge (docs/specs/009-elements/tag-colours.md).
  const el = resolveStockColours(withTagAccent(source, opts.tagColours), surface);
  const { opacity, shape, label: described } = describeBoxedExport(el, opts);
  let label = described;
  // What a self-drawing element writes its own text in: the label's resolved
  // colour and face, so a chart's key and a rail's captions read like every
  // other label on the canvas.
  const labelColor = label?.color ?? defaultTextColor(el, surface);
  const fontFamily = label?.fontFamily ?? exportFontFamily(el, opts.tabFont, opts.tabFinish);
  // The drawing style (docs/specs/008-canvas/finish.md): Professional's borders and corners, Sketch's or Marker's
  // hand-drawn body. Null when this element is not drawn by hand.
  const finish = resolveFinish(finishOf(el), opts.tabFinish);
  const sketch = isHandDrawn(finish)
    ? svgSketchedBody(el, shape, finish, !!opts.sketchBackdrop)
    : null;
  const opAttr = opacity !== 1 ? markup` opacity="${r2(opacity)}"` : '';
  // Rotation applies to the whole element (body + label) about its centre,
  // exactly like the canvas wrapper's CSS rotate.
  const rotation = rotationOf(el);
  const rotAttr = rotation
    ? markup` transform="rotate(${r2(rotation)} ${r2(el.x + el.width / 2)} ${r2(el.y + el.height / 2)})"`
    : '';
  // Drop shadow (docs/specs/008-canvas/element-shadows.md): reference the shared feDropShadow def the
  // document emitter collects via svgShadowDefs (deterministic id, so
  // this stays in lockstep without threading the def through).
  const shadow = supportsShadow(el) ? el.shadow : undefined;
  const shadowAttr = shadow ? markup` filter="url(#${shadowFilterId(shadow)})"` : '';
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  let shapeStr = '';
  if (el.type === 'table') {
    // The real grid (tracks / headers / zebra / per-cell text), not a
    // box-with-nothing. Tables carry no element label; the cells are the
    // content.
    return `<g${opAttr}${rotAttr}>${svgTableShape(el, surface)}${sketch ?? ''}</g>`;
  }
  if (el.type === 'freehand' && shape.kind === 'rect') {
    // The sketch's actual polyline instead of its bounding box; a Polygon-tool outline drawn by hand in its finish
    // (docs/specs/008-canvas/finish.md "Polygons").
    return `<g${opAttr}${rotAttr}>${sketch ?? svgFreehandShape(el, shape.stroke, shape.fill, finish)}</g>`;
  }
  if (el.type === 'path' && shape.kind === 'rect') {
    // The path's own curve (docs/specs/023-draw-mode/path-tool.md "Export"), or drawn by hand in its finish
    // (finish.md "Polygons and paths").
    return `<g${opAttr}${rotAttr}>${sketch ?? svgPathElementShape(el, shape.stroke, shape.fill, finish)}</g>`;
  }
  if (el.type === 'shape' && el.shape === 'code-block') {
    // The dark editor card + plain mono lines (docs/specs/009-elements/code-block.md); no label.
    return `<g${opAttr}${rotAttr}${shadowAttr}>${svgCodeBlockShape(el)}</g>`;
  }
  if (el.type === 'shape' && el.shape === 'legend' && shape.kind === 'rect') {
    // The key card with its swatch + label rows (docs/specs/009-elements/pie-chart.md).
    return `<g${opAttr}${rotAttr}${shadowAttr}>${svgLegendShape(
      el,
      shape.fill,
      shape.stroke,
      el.textColor ?? '#1e293b',
      opts.chartPalette,
      fontFamily,
    )}</g>`;
  }
  if (el.type === 'shape' && el.shape === 'plan-sheet') {
    const model = el.planSheet?.sheetId ? opts.sheets?.get(el.planSheet.sheetId) : undefined;
    return `<g${opAttr}${rotAttr}${shadowAttr}>${svgPlanSheet(el, model, surface)}</g>`;
  }
  if (
    el.type === 'shape' &&
    (el.shape === 'plan-board' || el.shape === 'plan-card' || el.shape === 'plan-view')
  ) {
    // Columns of cards, or one card, drawn from the document's items (docs/specs/026-plan/plan-board.md);
    // a plan view as its labelled box (plan-views.md).
    const body =
      el.shape === 'plan-board'
        ? svgPlanBoard(el, opts.items, surface, opts.itemTypes)
        : el.shape === 'plan-card'
          ? svgPlanCard(el, opts.items, surface, opts.itemTypes)
          : (opts.resolvePlanArt?.(el) ?? svgPlanView(el, surface));
    return `<g${opAttr}${rotAttr}${shadowAttr}>${body}</g>`;
  }
  if (el.type === 'shape' && el.shape === 'tab-window') {
    // Another tab of the document, fitted inside its frame (docs/specs/009-elements/tab-window.md "Exports"); its frame
    // named for its tab where the caller has no drawing.
    return `<g${opAttr}${rotAttr}${shadowAttr}>${svgTabWindow(el, opts.resolveTabWindow?.(el), el.strokeColor, surface, finish === 'sketch', fontFamily)}</g>`;
  }
  if (el.type === 'shape' && el.shape === 'checklist' && shape.kind === 'rect') {
    // The themed to-do card with its rows + done-count footer (docs/specs/009-elements/checklist.md).
    return `<g${opAttr}${rotAttr}${shadowAttr}>${svgChecklistShape(
      el,
      shape.fill,
      shape.stroke,
      el.textColor ?? '#1e293b',
      fontFamily,
    )}</g>`;
  }
  if (shape.kind === 'image') {
    shapeStr =
      (shape.href
        ? svgImageShape(el, shape.href, shape.objectFit, shape.radius)
        : markup`<rect x="${r2(el.x)}" y="${r2(el.y)}" width="${r2(el.width)}" height="${r2(el.height)}" rx="6"` +
          markup` fill="${EXPORT_IMAGE_FILL}" stroke="${EXPORT_IMAGE_STROKE}" stroke-width="1.5" stroke-dasharray="4 4"/>`) +
      // Its hand-drawn edge (finish.md "Images"), then a hero's caption card
      // (docs/specs/009-elements/web-components-and-no-groups.md), over the image.
      (sketch ?? '') +
      (el.type === 'image' ? svgHeroCaption(el, fontFamily) : '');
  } else if (sketch && (shape.kind === 'ellipse' || shape.kind === 'diamond')) {
    shapeStr = sketch;
  } else if (shape.kind === 'ellipse') {
    // Inset by half the border, as the canvas's CSS border sits inside.
    const b = el.type === 'shape' ? borderOf(el, finish) : { width: 1.5, dash: null };
    shapeStr = markup`<ellipse cx="${r2(cx)}" cy="${r2(cy)}" rx="${r2(Math.max(0, el.width / 2 - b.width / 2))}" ry="${r2(Math.max(0, el.height / 2 - b.width / 2))}" fill="${xmlEscape(shape.fill)}"${strokeAttrs(shape.stroke, b.width, b.dash)}/>`;
  } else if (shape.kind === 'diamond') {
    // Native at element coordinates, from the shared table's points, inset
    // by half the border so the tips stay inside the box (strokeInside).
    const b = el.type === 'shape' ? borderOf(el, finish) : { width: 1.5, dash: null };
    const inset = b.width / 2;
    const points = scaledPolygonPoints(
      DIAMOND_POINTS,
      el.x + inset,
      el.y + inset,
      Math.max(0, el.width - b.width),
      Math.max(0, el.height - b.width),
    );
    shapeStr = markup`<polygon points="${points}" fill="${xmlEscape(shape.fill)}"${strokeAttrs(shape.stroke, b.width, b.dash)} stroke-linejoin="round"/>`;
  } else if (shape.kind === 'rect') {
    // Shape silhouettes (hexagon / cylinder / document / devices / actor /
    // frame ...) mirror the editor overlay's geometry; kinds without one
    // (square / sticky / text-box / cards) stay a rounded rect, with the
    // stadium's full pill radius as the one native special case.
    const silhouette =
      el.type === 'shape' && hasShapeSilhouette(el.shape)
        ? svgShapeSilhouette(el, shape.fill, shape.stroke, finish)
        : null;
    const rx =
      el.type === 'shape' && el.shape === 'stadium'
        ? Math.min(el.width, el.height) / 2
        : // A sticky is die-cut paper: square corners, matching the canvas.
          el.type === 'sticky'
          ? 0
          : // A mind node is a soft-cornered pill-ish box (docs/specs/009-elements/mind-node.md), the one
            // rect kind the canvas rounds further than the usual 6, and the one
            // that honours its corner-radius pick (a round bubble-map node).
            el.type === 'shape' && el.shape === 'mind-node'
            ? mindNodeCornerPx(el, finish)
            : 6;
    // What this element draws INSTEAD of (or under) a plain label: its plot,
    // its value, its rows, its face. See svg-render-body.
    const face = svgElementBody(el, {
      labelColor,
      fontFamily,
      stroke: shape.stroke,
      fill: shape.fill,
      chartPalette: opts.chartPalette,
      label: label?.text ?? el.label ?? '',
      surface,
      resolveIconArt: opts.resolveIconArt,
      resolveEmojiArt: opts.resolveEmojiArt,
      tagColours: opts.tagColours,
      finish,
    });
    // A SELF-PAINTING element's body is its own: the canvas gives it a
    // wrapper with no border and no background (element-variant.ts), and the
    // export drew one anyway, framing every chart, progress element, rating
    // and rail in a box that is not on the canvas. Also gated on having drawn
    // a face, so a self-painting kind the export cannot draw yet (portal, an
    // unresolved icon) still renders its box rather than nothing at all. A
    // record and a page are NOT self-painting: their rows and masthead sit
    // inside a real box, so they keep it. A silhouette always wins: an actor
    // IS its figure.
    const selfPainting = el.type === 'shape' && SELF_PAINTING_SHAPES.has(el.shape);
    const box =
      sketch ??
      silhouette ??
      (selfPainting && face
        ? ''
        : el.type === 'shape'
          ? // A shape's border is the element's own (width, dash, radius), inset
            // like the canvas's CSS border (svg-render-border). A stadium and a
            // mind node keep their silhouette radius.
            borderedRect(
              el,
              shape.fill,
              shape.stroke,
              el.shape === 'stadium' || el.shape === 'mind-node' ? rx : undefined,
              finish,
            )
          : markup`<rect x="${r2(el.x)}" y="${r2(el.y)}" width="${r2(el.width)}" height="${r2(el.height)}" rx="${r2(rx)}" fill="${xmlEscape(shape.fill)}" stroke="${xmlEscape(shape.stroke)}" stroke-width="1.5"/>`);
    // What the canvas draws ON the box: a lane's title gutter (docs/specs/009-elements/lane.md) and a
    // browser frame's chrome strip (docs/specs/008-canvas/canvas-and-palette.md).
    const onBox =
      el.type === 'shape' && el.shape === 'lane'
        ? svgLaneGutter(el, shape.stroke)
        : el.type === 'shape' && el.shape === 'browser'
          ? svgBrowserChrome(el, shape.stroke)
          : el.type === 'shape' && el.shape === 'page'
            ? svgPageFold(el, shape.fill, shape.stroke, opts.paper ?? '#ffffff')
            : '';
    // An accent edge (docs/specs/008-canvas/accent-edge.md): over the fill, inside the border, under the label.
    const edgeBorder = el.type === 'shape' ? borderOf(el, finish) : null;
    const edge =
      el.type === 'shape' && edgeBorder
        ? svgAccentEdge(el, {
            stroke: shape.stroke,
            borderWidth: edgeBorder.width,
            radius: el.shape === 'stadium' || el.shape === 'mind-node' ? rx : edgeBorder.radius,
          })
        : '';
    shapeStr = box + edge + onBox + face;
  } else if (shape.kind === 'icon') {
    shapeStr = svgIconShape(el, shape.art, shape.stroke);
  } else if (shape.kind === 'sticker') {
    // The sticker's own art, nested over the whole element box. Its viewBox
    // comes from the builder (square for an emoji, a wide pill for a badge)
    // and `meet` keeps the plate un-warped, matching the canvas.
    shapeStr =
      markup`<svg x="${r2(el.x)}" y="${r2(el.y)}" width="${r2(el.width)}" height="${r2(el.height)}"` +
      markup` viewBox="${shape.art.viewBox}" preserveAspectRatio="xMidYMid meet" overflow="visible">` +
      `${shape.art.markup}</svg>`;
  }
  // Icons and stickers under Sketch draw through the hand-drawn wobble (docs/specs/008-canvas/finish.md), as on the
  // canvas; the export carries the filter's defs (svgSketchArtDefs).
  if (
    finish === 'sketch' &&
    finishWobblesArt(el) &&
    (shape.kind === 'icon' || shape.kind === 'sticker')
  )
    shapeStr = markup`<g filter="url(#${SKETCH_ART_FILTER_ID})">${shapeStr}</g>`;
  // An inline icon beside the label, as the canvas lays it out (svg-render-inline-icon); it moves the label aside.
  const iconArt =
    el.type === 'shape' &&
    acceptsInlineIcon(el) &&
    el.iconId &&
    (shape.kind === 'rect' || shape.kind === 'ellipse' || shape.kind === 'diamond') &&
    !selfLabelled(el)
      ? opts.resolveIconArt?.(el.iconId)
      : undefined;
  const inline =
    iconArt && el.type === 'shape'
      ? inlineIconLayout(el, label, iconArt, labelColor, el.textSize ?? 'scale')
      : null;
  if (inline) label = inline.label;
  if (inline) shapeStr += inline.icon;
  // A self-drawing element renders NO standard label on the canvas (its own
  // content is what it shows), so the export must not print one either: a
  // chart came out with "pie-chart" centred in the middle of it.
  const labelStr =
    !label || selfLabelled(el)
      ? ''
      : el.type === 'text' && hasWordmarkType(el)
        ? // Tracking, weight, case and arc (docs/specs/008-canvas/canvas-and-palette.md "Wordmark type").
          svgWordmarkLabel(el, label)
        : label.runs
          ? svgRichWrappedLabel(
              label.runs,
              label.x,
              label.y,
              label.anchor,
              label.maxWidth,
              label.valign,
              label.fontFamily,
            )
          : svgWrappedLabel(
              // Wrapped in the face it paints in, or a wide face breaks at the
              // wrong words and runs out of its element.
              wrapLabel(
                label.text,
                label.maxWidth,
                labelMeasure(label.size, label.bold, label.italic, label.fontFamily),
                !(el.type === 'shape' && el.shape === 'icon'),
              ),
              label.x,
              label.y,
              label.anchor,
              label.color,
              label.size,
              label.bold,
              label.italic,
              label.valign,
              label.fontFamily,
            );
  // An upright lane title turns about its frame's corner (docs/specs/009-elements/lane.md).
  const turned =
    labelStr && label?.turnAbout
      ? markup`<g transform="rotate(-90 ${r2(label.turnAbout.x)} ${r2(label.turnAbout.y)})">${labelStr}</g>`
      : labelStr;
  return `<g${opAttr}${rotAttr}${shadowAttr}>${shapeStr}${turned}</g>`;
}

// The <style> block declaring the webfonts an export actually used
// (docs/specs/004-interface-design/fonts.md), so the file carries its own typography instead of relying on
// the reader having Permanent Marker installed. Empty when nothing on the
// tab picked a face, keeping a plain export byte-identical to before.
//
// An `@import` of the Google stylesheet, not embedded font bytes: it keeps
// the file small and the renderer free of IO (it also runs in a Worker with
// no fetch budget for font binaries). The trade-off is honest — opened as a
// standalone file in a browser the faces load; in an offline vector editor,
// or when the SVG is used as an <img> src (which blocks external
// resources), the stack's system fallback paints instead, which is the same
// progressive-enhancement deal the canvas makes.
export function svgFontDefs(fontIds: readonly string[]): string {
  if (fontIds.length === 0) return '';
  const href = googleFontsHref(fontIds);
  return `<defs><style type="text/css">@import url("${xmlEscape(href)}");</style></defs>`;
}

// The <defs> block for every distinct element shadow in the list (docs/specs/008-canvas/element-shadows.md):
// one feDropShadow filter per unique value, ids matching what svgBoxed
// references. Empty string when nothing carries a shadow, so shadow-less
// documents stay byte-identical to before.
export function svgShadowDefs(elements: Element[]): string {
  const defs = new Map<string, string>();
  for (const el of elements) {
    if (el.type === 'arrow' || !supportsShadow(el) || !el.shadow) continue;
    const id = shadowFilterId(el.shadow);
    if (!defs.has(id)) defs.set(id, svgShadowFilterDef(el.shadow));
  }
  return defs.size ? `<defs>${[...defs.values()].join('')}</defs>` : '';
}

// True when svgBoxed draws something the PNG canvas drawers (drawBoxed)
// can't reproduce natively — the caller then rasterises this element's
// svgBoxed markup instead. Tables, freehand sketches, shape silhouettes,
// rotation, and resolved icon art all fall in.
export function boxedNeedsSvgRaster(
  el: BoxedElement,
  resolveIconArt?: ResolveIconArt,
  resolveStickerArt?: ResolveStickerArt,
  // The tab's finish (docs/specs/008-canvas/finish.md): the canvas drawers know only Flexible's borders.
  tabFinish?: Finish,
): boolean {
  if (rotationOf(el)) return true;
  if (resolveFinish(finishOf(el), tabFinish) !== 'flexible') return true;
  // A shadow renders via an feDropShadow filter def (docs/specs/008-canvas/element-shadows.md), which the
  // PNG canvas drawers can't reproduce natively.
  if (supportsShadow(el) && el.shadow) return true;
  // An accent edge (docs/specs/008-canvas/accent-edge.md) is a clipped bar only the SVG draws.
  if (resolvedAccentEdge(el)) return true;
  if (el.type === 'table' || el.type === 'freehand' || el.type === 'path') return true;
  // Wordmark type (tracking, weight, case, an arc) is drawn by the SVG alone.
  if (el.type === 'text' && hasWordmarkType(el)) return true;
  if (el.type === 'shape' && (hasShapeSilhouette(el.shape) || el.shape === 'stadium')) return true;
  // Anything whose BODY this module draws and the canvas drawers cannot: a
  // chart's plot, a progress value, a card's face, a lane's gutter, a
  // browser's chrome. Without this the PNG / PDF export kept drawing them as
  // plain boxes while the SVG export drew them properly, which is the same
  // inconsistency one file down.
  if (el.type === 'shape' && shapeHasBespokeBody(el.shape)) return true;
  // A person node's disc and lines (docs/specs/009-elements/org-chart.md) are drawn by the SVG alone.
  if (isPersonNode(el)) return true;
  if (el.type === 'shape' && el.shape === 'icon' && el.iconId && resolveIconArt?.(el.iconId))
    return true;
  // An inline icon beside a label (svg-render-inline-icon) is drawn by the SVG alone.
  if (el.type === 'shape' && acceptsInlineIcon(el) && el.iconId && resolveIconArt?.(el.iconId))
    return true;
  // A sticker is drawn art (plate + shadow + emoji or badge text) with no
  // canvas-drawer equivalent, so it always rasterises through its SVG.
  if (
    el.type === 'shape' &&
    el.shape === 'sticker' &&
    el.stickerId &&
    resolveStickerArt?.(el.stickerId)
  )
    return true;
  return false;
}

/** A drawing that would be larger than its caller allows (docs/specs/006-document/document-snapshots.md "A drawing has
 *  an end"). */
export class DrawingTooLargeError extends Error {
  override name = 'DrawingTooLargeError';
}

/** The most characters a drawing on one of our servers may come to. A Worker has 128 MB of memory, and holds a drawing
 *  as pieces, as text and as bytes at once. */
export const SERVER_DRAWING_MAX_SIZE = 8_000_000;

/** What a person or an agent reads in place of a drawing that a server stopped. */
export const DRAWING_TOO_LARGE_MESSAGE =
  'This tab holds too much to draw here. Open it in the editor and export it there, or move part of it to another tab.';

// Holds a drawing to `most` characters: each piece is stopped inside, while it is written, and all of them together
// by what they came to. Without a limit every piece is simply written.
function drawingWithin(most: number | undefined): (write: () => string) => string {
  if (most === undefined) return (write) => write();
  let left = most;
  return (write) => {
    try {
      const piece = markupWithin(left, write);
      left -= piece.length;
      if (left >= 0) return piece;
    } catch (error) {
      if (!(error instanceof MarkupTooLargeError)) throw error;
    }
    throw new DrawingTooLargeError();
  };
}

// Render a tab's elements to a complete SVG string on a solid background, sized
// to the content bounds with padding. Layer bands paint bottom -> top with
// frame sections behind their band-mates (docs/specs/006-document/layers.md + docs/specs/008-canvas/canvas-and-palette.md), everything else
// in array order as on the canvas. Hidden layers are skipped, so server snapshots (docs/specs/006-document/document-snapshots.md) and
// MCP inline images match what the canvas shows. No isometric projection or
// backdrop pattern — those are in-app export extras (apps/live/lib/export-tab).
export function renderElementsToSvg(
  tab: Tab,
  opts: {
    padding?: number;
    background?: string;
    resolveImageHref?: ResolveImageHref;
    resolveIconArt?: ResolveIconArt;
    resolveStickerArt?: ResolveStickerArt;
    resolveEmojiArt?: ResolveEmojiArt;
    // The document's items, so Plan boards and cards draw their cards (docs/specs/026-plan/plan-board.md).
    items?: ReadonlyMap<string, Item>;
    // The document's item types (docs/specs/026-plan/item-types.md).
    itemTypes?: readonly ItemTypeDef[];
    // Each Sheet element's window of cells (docs/specs/029-sheets/sheet.md "Exports and images"), by sheet id,
    // worked out by the caller with the sheets engine. Without one a sheet draws its frame and headers.
    sheets?: ReadonlyMap<string, SheetRenderModel>;
    // A plan view's or placeholder's picture (a Dashboard laid out, @livedoc/plan-art); its labelled box when
    // absent or answering nothing.
    resolvePlanArt?: ResolvePlanArt;
    // Each tab window's tab (docs/specs/009-elements/tab-window.md "Exports"); its frame named for its tab without.
    resolveTabWindow?: ResolveTabWindow;
    // The most characters the drawing may come to: past it the drawing stops where it is and throws
    // DrawingTooLargeError. A server sets it; whoever draws on their own computer need not.
    maxSize?: number;
  } = {},
): string {
  const within = drawingWithin(opts.maxSize);
  const padding = opts.padding ?? EXPORT_PADDING;
  const visible = visibleLayerElements(tab.elements, tab.layers);
  // Shapes something sits on keep a solid fill under Sketch (sketch-backdrop.ts), as on the canvas.
  const backdrops = sketchBackdropIds(visible, tab.finish);
  // Every caption laid out once, in document order, so labels see each other.
  const labels = arrowLabelPass(tab.elements, {
    fontFamilyOf: (a) => arrowLabelFontStack(a, tab.font, tab.finish),
  });
  const bg = opts.background ?? tab.backgroundColor ?? EXPORT_BG;
  // What you export is what you see: an element with no colours of its own is
  // drawn in the ink of the paper it is being exported onto (docs/specs/007-editor/live-app.md), so a
  // dark canvas exports dark-canvas elements rather than pale ones.
  const surface = canvasSurface(bg);
  // Kept candidate contexts, drawn beneath the notes (docs/specs/021-event-storming/candidate-contexts.md), and how
  // far their outlines reach past them.
  const contexts = svgCandidateContexts(tab.elements, visible, surface, bg);
  // The tape of each pivotal event (docs/specs/021-event-storming/board-structure.md "Pivotal events"), beneath the
  // notes too.
  const structure = svgPivotalTapes(tab.elements, visible, surface);
  const bounds = withContextReach(
    withContextReach(contentBounds(visible, labels), contexts.bounds),
    structure.bounds,
  );
  const vbX = bounds.x - padding;
  const vbY = bounds.y - padding;
  const vbW = bounds.w + padding * 2;
  const vbH = bounds.h + padding * 2;
  const parts: string[] = [
    markup`<svg xmlns="http://www.w3.org/2000/svg" width="${r2(vbW)}" height="${r2(vbH)}" viewBox="${r2(vbX)} ${r2(vbY)} ${r2(vbW)} ${r2(vbH)}">`,
    markup`<rect x="${r2(vbX)}" y="${r2(vbY)}" width="${r2(vbW)}" height="${r2(vbH)}" fill="${xmlEscape(bg)}"/>`,
  ];
  // Webfont declarations for the faces this tab uses (docs/specs/004-interface-design/fonts.md), including
  // the one the event-storming notation asks for on its notes.
  // The categorical ramp the tab's theme gives its charts (docs/specs/009-elements/pie-chart.md), which is
  // what the canvas hands them. Without it every exported chart fell back to
  // the built-in ramp and came out in different colours to the canvas.
  const chartPalette = themeChartPalette(
    getBuiltInTheme(tab.theme, surface === 'dark' ? 'dark' : 'light'),
  );
  const fontDefs = svgFontDefs(exportFontIds(visible, tab.font, opts.sheets, tab.finish));
  if (fontDefs) parts.push(fontDefs);
  // Element-shadow filter defs (docs/specs/008-canvas/element-shadows.md); empty string when none.
  const shadowDefs = svgShadowDefs(visible);
  if (shadowDefs) parts.push(shadowDefs);
  const sketchArtDefs = svgSketchArtDefs(visible, tab.finish);
  if (sketchArtDefs) parts.push(sketchArtDefs);
  // Per band, in the canvas's paint order (docs/specs/006-document/layers.md): arrows and boxes
  // interleave by array order, so an arrow sent behind a box stays behind it.
  // A dimmed layer wraps its band in a <g opacity>.
  // The tab's tag colours (docs/specs/009-elements/tag-colours.md): a mapped card's edge and chips.
  const tagColours = tagColoursOf(tab);
  if (contexts.lines) parts.push(contexts.lines);
  if (structure.tapes) parts.push(structure.tapes);
  // Numbered mind nodes are led by their number (docs/specs/009-elements/mind-node.md "Numbered nodes"); a group is a
  // frame, drawn as one.
  const numbered = new Map(withMindNumberLabels(tab.elements).map((el) => [el.id, el]));
  const haloRoots = mindHaloRoots(tab.elements);
  for (const band of layerBands(tab.elements, tab.layers)) {
    const inner = band.elements.map((original) => {
      const el = numbered.get(original.id) ?? original;
      return within(() =>
        el.type === 'arrow'
          ? svgArrow(
              el,
              tab.elements,
              surface,
              tab.font,
              labels,
              undefined,
              visible,
              bg,
              tab.finish,
            )
          : svgBoxed(el, {
              resolveImageHref: opts.resolveImageHref,
              resolveIconArt: opts.resolveIconArt,
              resolveStickerArt: opts.resolveStickerArt,
              resolveEmojiArt: opts.resolveEmojiArt,
              tabFont: tab.font,
              tabFinish: tab.finish,
              sketchBackdrop: backdrops.has(el.id),
              surface,
              paper: bg,
              chartPalette,
              items: opts.items,
              itemTypes: opts.itemTypes,
              sheets: opts.sheets,
              resolvePlanArt: opts.resolvePlanArt,
              resolveTabWindow: opts.resolveTabWindow,
              tagColours,
              mindHalo: haloRoots.has(el.id),
            }),
      );
    });
    const opacity = layerOpacityOf(band.layer);
    parts.push(
      opacity < 1 ? markup`<g opacity="${r2(opacity)}">${inner.join('\n')}</g>` : inner.join('\n'),
    );
  }
  // Their names over the notes.
  if (contexts.names) parts.push(contexts.names);
  parts.push('</svg>');
  return parts.join('\n');
}
