// A notebook page as a board scene (docs/specs/020-import-export/remarkable-import.md "Mapping"): pen lines as marker
// ink with their pressure, highlighters as highlighter marks, typed text as one text box, layers flattened back to
// front, nothing silent. One tablet unit is one canvas px (R4); `x` moves right by half the page's width, the tablet
// measuring it from the page's centre. A sent board's page is framed onto the canvas rectangle it showed instead
// ("Notes on a board", R32): measured from the centre of the page the frame names, scaled, then moved.
import type {
  BoardScene,
  SceneInk,
  SceneItem,
  SceneNote,
  SceneStroke,
  SceneTextItem,
} from '@livedoc/board-scene';
import { GREY_PEN_COLOUR, penColourHex, type PenColourName } from '@livedoc/document';
import type { RmLine } from './blocks';
import { RM_DEFAULT_PAGE, RM_TEXT_TOP, paragraphPitch, type RmPage } from './page';
import { PARAGRAPH_STYLE } from './text';

/** Typed text's size on the board (R15): about half the 70-unit pitch of its paragraphs. */
export const RM_TEXT_FONT_PX = 32;
/** A point's width is in quarter units. */
const POINT_WIDTH_UNITS = 4;
/** A line with no point widths is as wide as rmc draws a fineliner: its thickness scale times this (R16). */
const FINELINER_WIDTH_PER_SCALE = 1.8;
const PRESSURE_MAX = 255;

// The tablet's tools (rmscene's `Pen`).
const ERASERS: ReadonlySet<number> = new Set([6, 8]);
const HIGHLIGHTERS: ReadonlySet<number> = new Set([5, 18, 23]);
// Brush, pencil, mechanical pencil and calligraphy: drawn with a texture the marker has not.
const TEXTURED: ReadonlySet<number> = new Set([0, 12, 1, 14, 7, 13, 21]);

const stock = (name: PenColourName) => ({ hex: penColourHex(name, 'light') });

// The tablet's colours (rmscene's `PenColor`) by number, light-reference: black is the board's ink, each named colour
// the stock colour of its name, cyan Teal and magenta Violet (R13), white its hex (R14).
const COLOURS: Readonly<Record<number, SceneStroke['colour']>> = {
  0: 'ink',
  1: stock(GREY_PEN_COLOUR),
  2: { hex: '#ffffff' },
  3: stock('yellow'),
  4: stock('green'),
  5: stock('pink'),
  6: stock('blue'),
  7: stock('red'),
  8: stock(GREY_PEN_COLOUR),
  10: stock('green'),
  11: stock('teal'),
  12: stock('violet'),
  13: stock('yellow'),
};
// A highlight with no colour of its own: the tablet's default highlighter is yellow.
const HIGHLIGHT_DEFAULT = stock('yellow');

export const RM_NOTE = {
  textures: 'Pencil, brush and calligraphy textures were drawn as plain ink',
  layers: 'Layers were flattened into one',
  textStyles: 'Typed text styles (headings, bold, bullets) were made plain',
  hiddenLayers: 'Hidden layers were left out',
  unknownParts: "Parts of a page this reader doesn't know were skipped",
  pdfHighlights: "Highlights of a PDF's text were skipped",
  addedPages: 'Pages added on the tablet were left out',
} as const;

const hexOf = ([r, g, b]: readonly number[]): string =>
  `#${[r, g, b].map((n) => n!.toString(16).padStart(2, '0')).join('')}`;

function colourOf(line: RmLine, highlighter: boolean): SceneStroke['colour'] {
  if (highlighter && line.rgba) return { hex: hexOf(line.rgba) };
  const named = COLOURS[line.colour];
  if (named) return named;
  if (line.rgba) return { hex: hexOf(line.rgba) };
  return highlighter ? HIGHLIGHT_DEFAULT : 'ink';
}

function widthOf(line: RmLine): number {
  const widths = line.points
    .map((p) => p.width)
    .filter((w) => w > 0)
    .sort((a, b) => a - b);
  if (widths.length === 0) return line.thicknessScale * FINELINER_WIDTH_PER_SCALE;
  return widths[Math.floor(widths.length / 2)]! / POINT_WIDTH_UNITS;
}

const clampPressure = (pressure: number): number =>
  Math.min(1, Math.max(0, pressure / PRESSURE_MAX));

/**
 * Where a page lands: its tablet units moved right by half `pageWidth` (the tablet measures `x` from the centre),
 * scaled by `scale`, then moved by (`x`, `y`).
 */
export type RmFrame = {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly pageWidth: number;
};

/** A point of the page on the canvas. */
const placed = (f: RmFrame, x: number, y: number) => ({
  x: f.x + (x + f.pageWidth / 2) * f.scale,
  y: f.y + y * f.scale,
});

function inkOf(line: RmLine, key: string, f: RmFrame): SceneInk {
  const highlighter = HIGHLIGHTERS.has(line.tool);
  return {
    kind: 'ink',
    key,
    points: line.points.map((p) => ({ ...placed(f, p.x, p.y), p: clampPressure(p.pressure) })),
    stroke: { colour: colourOf(line, highlighter), widthPx: widthOf(line) * f.scale },
    ...(highlighter ? { highlighter: true } : {}),
  };
}

function textOf(page: RmPage, f: RmFrame): { item: SceneTextItem; styled: number } | null {
  const paragraphs = page.text?.paragraphs ?? [];
  const words = paragraphs.map((p) => p.text).join('\n');
  if (!page.text || !words.trim()) return null;
  const { root } = page.text;
  const pitches = paragraphs.map((p) => paragraphPitch(p.style));
  const plain = (style: number) =>
    style === PARAGRAPH_STYLE.plain || style === PARAGRAPH_STYLE.basic;
  // The first paragraph's baseline sits one pitch below where the text starts, as rmc draws it.
  const at = placed(f, root.x, root.y + RM_TEXT_TOP + pitches[0]! - RM_TEXT_FONT_PX);
  return {
    item: {
      kind: 'text',
      key: 'text',
      ...at,
      width: root.width * f.scale,
      height: pitches.reduce((a, b) => a + b, 0) * f.scale,
      sizing: 'wrap',
      text: { text: words, fontPx: RM_TEXT_FONT_PX * f.scale, family: 'sans', colour: 'ink' },
    },
    styled: paragraphs.filter((p) => !plain(p.style) || p.formatted).length,
  };
}

/**
 * Page `number` (from 1) as a board scene: its tab named "Page N" (R5), one tablet unit a canvas px from the page's
 * top-left (R4), unless a frame says otherwise.
 */
export function pageScene(
  page: RmPage,
  number: number,
  frame: RmFrame = { x: 0, y: 0, scale: 1, pageWidth: (page.paper ?? RM_DEFAULT_PAGE)[0] },
): BoardScene {
  const items: SceneItem[] = [];
  let textured = 0;
  page.lines.forEach((line, i) => {
    if (ERASERS.has(line.tool)) return;
    if (TEXTURED.has(line.tool)) textured += 1;
    items.push(inkOf(line, `line-${i}`, frame));
  });
  const text = textOf(page, frame);
  if (text) items.push(text.item);
  const notes: SceneNote[] = [
    { rule: RM_NOTE.textures, count: textured },
    { rule: RM_NOTE.layers, count: page.layers.withLines > 1 ? page.layers.withLines : 0 },
    { rule: RM_NOTE.textStyles, count: text?.styled ?? 0 },
    { rule: RM_NOTE.hiddenLayers, count: page.layers.hidden, kind: 'skipped' },
    {
      rule: RM_NOTE.unknownParts,
      count: page.unknownBlocks + page.unreadableBlocks,
      kind: 'skipped',
    },
    { rule: RM_NOTE.pdfHighlights, count: page.glyphs, kind: 'skipped' },
  ];
  return {
    source: 'remarkable',
    title: `Page ${number}`,
    authoredOn: 'light',
    background: { appearance: 'light', pattern: 'plain' },
    items,
    assets: [],
    notes: notes.filter((n) => n.count > 0),
  };
}
