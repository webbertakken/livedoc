// Each mark tool's look (docs/specs/035-pdf-documents/marks.md "Making a mark": The tool's look is remembered, A tool's
// line), one person's, kept in their browser for every PDF: the colour and opacity chosen for a kind, for a kind with a
// line its width and line style, for a Rectangle, an Ellipse, a Polygon or a Cloud its fill, for a Line, an Arrow or
// Connected lines its last end, and for a Text or a Callout its font and size, each over the kind's first look. A stored value
// that is none of these, or a kind that has no such part, is passed over as if nothing were kept. A stamp's colour is
// its own (marks.md "Stamps"), so a stamp has no look here.
import { useSyncExternalStore } from 'react';
import {
  LINE_ENDS,
  LINE_STYLES,
  MARK_FONTS,
  MARK_KINDS,
  PDF_TEXT_SIZE_MAX_PT,
  PDF_TEXT_SIZE_MIN_PT,
  type LineEnd,
  PDF_MARK_WIDTH_MAX_PT,
  PDF_MARK_WIDTH_MIN_PT,
  type LineStyle,
  type MarkKind,
  TEXT_MARK_LOOKS,
  NOTE_LOOK,
} from '@livedoc/pdf-documents';
import { createListeners } from '@/lib/listeners';
import { readLocalStorageSafe, writeLocalStorageSafe } from '@/lib/local-storage-safe';
import { DRAWING_LOOK, DRAWING_WIDTH_PT } from './pdf-drawing';
import { SHAPE_LOOK, SHAPE_WIDTH_PT } from './pdf-shape';
import type { ToolLine, ToolLook, ToolParts } from './pdf-tool-look';
import { FIRST_FONT, TYPED_LOOK } from './pdf-typed';
import { INSERT_LOOK } from './pdf-insert-text';
import { REDACTION_LOOK } from './pdf-redaction-mark';

/** The kinds a person chooses a look for: every kind but a stamp, and an Area highlight, whose look is Highlight's. */
export type LookedKind = Exclude<MarkKind, 'stamp' | 'area'>;
export const LOOKED_KINDS = MARK_KINDS.filter(
  (kind): kind is LookedKind => kind !== 'stamp' && kind !== 'area',
);

/** The kinds drawn with a line, whose tool keeps a width and a line style. */
export const LINED_KINDS = [
  'drawing',
  'line',
  'arrow',
  'rectangle',
  'ellipse',
  'polygon',
  'cloud',
  'polyline',
] as const;
export type LinedKind = (typeof LINED_KINDS)[number];
/** The kinds with an inside, whose tool keeps a fill: a Rectangle, an Ellipse, a Polygon and a Cloud. */
export const FILLED_KINDS = ['rectangle', 'ellipse', 'polygon', 'cloud'] as const;
export type FilledKind = (typeof FILLED_KINDS)[number];

/** The kinds with a last end a tool keeps: a Line, an Arrow and Connected lines. */
export const ENDED_KINDS = ['line', 'arrow', 'polyline'] as const;
export type EndedKind = (typeof ENDED_KINDS)[number];
/** The kinds of words typed onto the page, whose tool keeps a font and a size: a Text and a Callout. */
export const SIZED_KINDS = ['text', 'callout'] as const;
export type SizedKind = (typeof SIZED_KINDS)[number];

export const isEndedKind = (kind: string): kind is EndedKind =>
  (ENDED_KINDS as readonly string[]).includes(kind);
export const isSizedKind = (kind: string): kind is SizedKind =>
  (SIZED_KINDS as readonly string[]).includes(kind);

export const isLinedKind = (kind: string): kind is LinedKind =>
  (LINED_KINDS as readonly string[]).includes(kind);
export const isFilledKind = (kind: string): kind is FilledKind =>
  (FILLED_KINDS as readonly string[]).includes(kind);

export type MarkLooks = Readonly<Record<LookedKind, ToolLook>>;

/** Each kind's first look, before a person chooses another (marks.md "Making a mark"). */
export const FIRST_LOOKS: MarkLooks = {
  ...TEXT_MARK_LOOKS,
  drawing: { ...DRAWING_LOOK, width: DRAWING_WIDTH_PT },
  line: { ...SHAPE_LOOK, width: SHAPE_WIDTH_PT },
  arrow: { ...SHAPE_LOOK, width: SHAPE_WIDTH_PT },
  rectangle: { ...SHAPE_LOOK, width: SHAPE_WIDTH_PT },
  ellipse: { ...SHAPE_LOOK, width: SHAPE_WIDTH_PT },
  polygon: { ...SHAPE_LOOK, width: SHAPE_WIDTH_PT },
  cloud: { ...SHAPE_LOOK, width: SHAPE_WIDTH_PT },
  polyline: { ...SHAPE_LOOK, width: SHAPE_WIDTH_PT },
  text: TYPED_LOOK,
  callout: TYPED_LOOK,
  note: NOTE_LOOK,
  insert: INSERT_LOOK,
  pinned: NOTE_LOOK,
  redaction: REDACTION_LOOK,
};

const LOOKS_KEY = 'livedoc:v2:pdf-mark-looks';
const LINES_KEY = 'livedoc:v2:pdf-mark-lines';
const PARTS_KEY = 'livedoc:v2:pdf-mark-parts';
/** A tool's kept parts: its opacity, and its last end, font and size where its kind keeps them. */
type Part = ToolParts & { readonly opacity?: number };
/** What a tool's part is set to: null for opacity, an end, a font or a size returns it to the kind's first look. */
export type ToolPartChoice =
  | { opacity: number | null }
  | { lineEnd: LineEnd | null }
  | { font: string | null }
  | { size: number | null };
const COLOUR = /^#[0-9a-f]{6}$/;

type Colours = Partial<Record<LookedKind, string>>;
type Lines = Partial<Record<LinedKind, ToolLine>>;
type Parts = Partial<Record<LookedKind, Part>>;

let colours: Colours | null = null;
let lines: Lines | null = null;
let parts: Parts | null = null;
let looks: MarkLooks | null = null;
const listeners = createListeners();

// What is kept under a key, as an object; anything else is nothing kept.
function keptObject(key: string): Readonly<Record<string, unknown>> {
  try {
    const raw: unknown = JSON.parse(readLocalStorageSafe(key) ?? '{}');
    return typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

// The colours kept, by kind; anything else kept is let go.
const keptColours = (): Colours =>
  Object.fromEntries(
    Object.entries(keptObject(LOOKS_KEY)).filter(
      ([kind, colour]) =>
        LOOKED_KINDS.includes(kind as LookedKind) &&
        typeof colour === 'string' &&
        COLOUR.test(colour),
    ),
  );

const isWidth = (width: unknown): width is number =>
  typeof width === 'number' && width >= PDF_MARK_WIDTH_MIN_PT && width <= PDF_MARK_WIDTH_MAX_PT;

/** A kind's line as kept, each part checked on its own: a part that is not one is let go. */
function lineOf(kind: LinedKind, raw: unknown): ToolLine {
  if (typeof raw !== 'object' || raw === null) return {};
  const { width, lineStyle, fill } = raw as Record<string, unknown>;
  return {
    ...(isWidth(width) ? { width } : {}),
    ...(typeof lineStyle === 'string' &&
    lineStyle !== 'solid' &&
    LINE_STYLES.includes(lineStyle as LineStyle)
      ? { lineStyle: lineStyle as Exclude<LineStyle, 'solid'> }
      : {}),
    ...(isFilledKind(kind) && typeof fill === 'string' && COLOUR.test(fill) ? { fill } : {}),
  };
}

const isOpacity = (opacity: unknown): opacity is number =>
  typeof opacity === 'number' && opacity > 0 && opacity <= 1;
const isSize = (size: unknown): size is number =>
  typeof size === 'number' && size >= PDF_TEXT_SIZE_MIN_PT && size <= PDF_TEXT_SIZE_MAX_PT;
const isFont = (font: unknown): font is string =>
  typeof font === 'string' && MARK_FONTS.includes(font);

/** A kind's parts as kept, each checked on its own and for whether the kind keeps it: any other is let go. */
function partOf(kind: LookedKind, raw: unknown): Part {
  if (typeof raw !== 'object' || raw === null) return {};
  const { opacity, lineEnd, font, size } = raw as Record<string, unknown>;
  return {
    ...(isOpacity(opacity) ? { opacity } : {}),
    ...(isEndedKind(kind) && LINE_ENDS.includes(lineEnd as LineEnd)
      ? { lineEnd: lineEnd as LineEnd }
      : {}),
    ...(isSizedKind(kind) && isFont(font) ? { font } : {}),
    ...(isSizedKind(kind) && isSize(size) ? { size } : {}),
  };
}

const keptParts = (): Parts =>
  Object.fromEntries(
    Object.entries(keptObject(PARTS_KEY)).flatMap(([kind, raw]) => {
      if (!LOOKED_KINDS.includes(kind as LookedKind)) return [];
      const part = partOf(kind as LookedKind, raw);
      return Object.keys(part).length > 0 ? [[kind, part]] : [];
    }),
  );

const keptLines = (): Lines =>
  Object.fromEntries(
    Object.entries(keptObject(LINES_KEY)).flatMap(([kind, raw]) => {
      if (!isLinedKind(kind)) return [];
      const line = lineOf(kind, raw);
      return Object.keys(line).length > 0 ? [[kind, line]] : [];
    }),
  );

const lookedWith = (colours: Colours, lines: Lines, parts: Parts): MarkLooks =>
  Object.fromEntries(
    LOOKED_KINDS.map((kind) => [
      kind,
      {
        ...FIRST_LOOKS[kind],
        ...(colours[kind] ? { colour: colours[kind] } : {}),
        ...(isLinedKind(kind) ? lines[kind] : {}),
        ...parts[kind],
      },
    ]),
  ) as unknown as MarkLooks;

export function markLooks(): MarkLooks {
  colours ??= keptColours();
  lines ??= keptLines();
  parts ??= keptParts();
  looks ??= lookedWith(colours, lines, parts);
  return looks;
}

function changed(nextColours: Colours, nextLines: Lines, nextParts: Parts): void {
  colours = nextColours;
  lines = nextLines;
  parts = nextParts;
  looks = lookedWith(nextColours, nextLines, nextParts);
  listeners.notify();
}

/** A kind's colour chosen, `#rrggbb`; null returns it to the kind's first look. */
export function setMarkColour(kind: LookedKind, colour: string | null): void {
  const chosen = colour?.toLowerCase() ?? null;
  if (chosen !== null && !COLOUR.test(chosen)) return;
  const next = { ...(colours ?? keptColours()) };
  if (chosen === null) delete next[kind];
  else next[kind] = chosen;
  // A blocked write keeps the look for this page only.
  writeLocalStorageSafe(LOOKS_KEY, JSON.stringify(next));
  changed(next, lines ?? keptLines(), parts ?? keptParts());
}

/**
 * Part of a lined kind's line chosen: a width within the range a mark's may be, a line style (Solid the kind's own),
 * or a Rectangle's or an Ellipse's fill, `#rrggbb`, null for none. Answers whether it was taken.
 */
export function setMarkLine(
  kind: LinedKind,
  part: { width: number } | { lineStyle: LineStyle } | { fill: string | null },
): boolean {
  const held = { ...(lines ?? keptLines())[kind] };
  if ('width' in part) {
    if (!isWidth(part.width)) return false;
    held.width = part.width;
  } else if ('lineStyle' in part) {
    if (!LINE_STYLES.includes(part.lineStyle)) return false;
    if (part.lineStyle === 'solid') delete held.lineStyle;
    else held.lineStyle = part.lineStyle;
  } else {
    const fill = part.fill?.toLowerCase() ?? null;
    if (!isFilledKind(kind) || (fill !== null && !COLOUR.test(fill))) return false;
    if (fill === null) delete held.fill;
    else held.fill = fill;
  }
  const next: Lines = { ...(lines ?? keptLines()), [kind]: held };
  if (Object.keys(held).length === 0) delete next[kind];
  writeLocalStorageSafe(LINES_KEY, JSON.stringify(next));
  changed(colours ?? keptColours(), next, parts ?? keptParts());
  return true;
}

/**
 * A kind's opacity (above 0, at most 1), or its last end, font or size where its kind keeps one, chosen; null returns
 * it to the kind's first look. Helvetica is the first font, so it is held as none. Answers whether it was taken.
 */
export function setMarkPart(kind: LookedKind, choice: ToolPartChoice): boolean {
  const [[part, value]] = Object.entries(choice) as [[keyof Part, unknown]];
  const held: Record<string, unknown> = { ...(parts ?? keptParts())[kind] };
  const kept = value === null || (part === 'font' && value === FIRST_FONT) ? undefined : value;
  if (kept !== undefined && Object.keys(partOf(kind, { [part]: kept })).length === 0) return false;
  if (kept === undefined) delete held[part];
  else held[part] = kept;
  const next: Parts = { ...(parts ?? keptParts()), [kind]: held };
  if (Object.keys(held).length === 0) delete next[kind];
  writeLocalStorageSafe(PARTS_KEY, JSON.stringify(next));
  changed(colours ?? keptColours(), lines ?? keptLines(), next);
  return true;
}

export function useMarkLooks(): MarkLooks {
  return useSyncExternalStore(listeners.subscribe, markLooks, () => FIRST_LOOKS);
}

// For tests: forget the looks read so far.
export function resetMarkLooks(): void {
  colours = null;
  lines = null;
  parts = null;
  looks = null;
}
