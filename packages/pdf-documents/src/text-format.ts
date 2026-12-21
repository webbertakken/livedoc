// A text box's formats (docs/specs/035-pdf-documents/editing-text.md "Formatting"): what a run changes of the look of
// the fragment it takes its look from, and what a box changes of what was measured. A format put back to the
// fragment's own is no format, so a run or a box with nothing changed holds none. Read as they arrive, since they
// come from other people's browsers: a format outside its limits is refused. Pure: plain values only.
import { DOCUMENT_DEFAULT_FONT, DocumentFonts } from '@livedoc/document';
import { MarkFonts } from './mark-fonts';
import type { BoxAlign } from './text-box-shape';

/** The least and the most a run's size may be, in points. */
export const PDF_TEXT_RUN_SIZE_MIN_PT = 1;
export const PDF_TEXT_RUN_SIZE_MAX_PT = 400;
/** (default) A superscript's or a subscript's size, as a share of its run's: a text document's usual. */
export const PDF_TEXT_SCRIPT_SIZE = 0.65;
/** (default) How far a superscript is raised and a subscript lowered, in ems of its run's size. */
export const PDF_TEXT_SUPERSCRIPT_EM = 0.35;
export const PDF_TEXT_SUBSCRIPT_EM = 0.15;
/** (default) An underline's or a strikethrough's thickness, in ems: a Latin face's usual underline. */
export const PDF_TEXT_RULE_EM = 0.06;
/** (default) Where an underline lies below the baseline and a strikethrough above it, in ems. */
export const PDF_TEXT_UNDERLINE_EM = 0.12;
export const PDF_TEXT_STRIKE_EM = 0.28;
/** (default) Character spacing, thousandths of an em: tight as a display face, loose as letterspaced capitals. */
export const PDF_TEXT_SPACING_MIN = -200;
export const PDF_TEXT_SPACING_MAX = 1_000;
/** (default) Horizontal scale, per cent. */
export const PDF_TEXT_SCALE_MIN = 25;
export const PDF_TEXT_SCALE_MAX = 400;
/** (default) Line spacing, a multiple of single: set tight to four lines apart. */
export const PDF_TEXT_LINE_SPACING_MIN = 0.5;
export const PDF_TEXT_LINE_SPACING_MAX = 4;
/** (default) Space before or after a paragraph, in points. */
export const PDF_TEXT_PARAGRAPH_SPACING_MAX = 400;
/** (default) A box's narrowest width, in points: about two letters at 10 points. Safe range: 6 to 36. */
export const PDF_TEXT_BOX_MIN_WIDTH_PT = 12;
/** The farthest a box is moved, and its widest width, in points: the largest page side PDF allows (200 inches). */
export const PDF_TEXT_BOX_PLACE_MAX_PT = 14_400;

export type TextScript = 'super' | 'sub';

/** What a run changes of its fragment's look; each absent where it is the fragment's own. */
export type RunFormat = {
  /** Points. */
  readonly size?: number;
  /** `#rrggbb`, lower case. */
  readonly colour?: string;
  readonly underline?: true;
  readonly strike?: true;
  /** The weight the run is set in, bold or regular, where it is not its fragment's own. */
  readonly bold?: boolean;
  /** The slant the run is set in, where it is not its fragment's own. */
  readonly italic?: boolean;
  readonly script?: TextScript;
  /** Thousandths of an em, never 0. */
  readonly spacing?: number;
  /** Per cent, never 100. */
  readonly scale?: number;
  /**
   * A family every character is drawn in: a served family of the document fonts' menu, as the catalogue spells it, or
   * one of the page's own fonts, as a notice names it.
   */
  readonly font?: string;
};

/** What a box changes of what was measured. */
export type BoxFormat = {
  readonly align?: BoxAlign;
  /** A multiple of single. */
  readonly lineSpacing?: number;
  /** Points between paragraphs, before and after each. */
  readonly before?: number;
  readonly after?: number;
  /** The family standing for the default one in Missing glyphs: a served family of the menu, never Arimo. */
  readonly fallback?: string;
  /** How far the box is moved across and up its page, in points ("Boxes as objects"). */
  readonly moveX?: number;
  readonly moveY?: number;
  /** Its width, in points, where it is not its own as measured. */
  readonly width?: number;
  /** How far it is turned anticlockwise about its middle as read, in degrees: over -180, up to 180, never 0. */
  readonly turn?: number;
};

/** A change to a format: a value sets it, null takes it away. */
export type FormatPatch<F> = { readonly [K in keyof F]-?: F[K] | null | false | undefined };
export type RunFormatPatch = Partial<
  Omit<FormatPatch<RunFormat>, 'underline' | 'strike'> & {
    underline: boolean | null;
    strike: boolean | null;
  }
>;
export type BoxFormatPatch = Partial<FormatPatch<BoxFormat>>;

/** How a run is set, from its fragment's own size: the size it is drawn at, its rise, its scale and its spacing. */
export type RunSetting = {
  readonly size: number;
  /** Points above the line's baseline. */
  readonly rise: number;
  /** A share: 1 as the font is. */
  readonly scale: number;
  /** Points after each character. */
  readonly spacing: number;
};

const COLOUR = /^#[0-9a-f]{6}$/i;
const ALIGNS: ReadonlySet<string> = new Set<BoxAlign>(['left', 'centre', 'right', 'justified']);
const SCRIPTS: ReadonlySet<string> = new Set<TextScript>(['super', 'sub']);
/** The longest name of a file's font a notice shows or a run chooses, in characters. */
export const PDF_TEXT_FONT_NAME_MAX = 64;
const PRINTABLE = /^[\x20-\x7e]+$/;

/** (default) The family a box falls back to with no fallback of its own: the default family as LiveDoc draws it. */
export const PDF_TEXT_DEFAULT_FAMILY = DocumentFonts.drawnIn(DOCUMENT_DEFAULT_FONT)!;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const within = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * A field's check, the value that is no change at all, whether false is a value of it rather than none, and how a
 * patch's number is brought to the field's own form before it is checked.
 */
type Field = {
  read: (value: unknown) => unknown;
  own?: unknown;
  either?: true;
  normal?: (value: number) => number;
};

/** A turn in degrees taken into over -180 and up to 180. */
const halfTurn = (degrees: number): number => {
  const turned = ((((degrees + 180) % 360) + 360) % 360) - 180;
  return turned === -180 ? 180 : turned;
};

const yesOrNo = (value: unknown) => (typeof value === 'boolean' ? value : null);

const RUN_FIELDS: Readonly<Record<keyof RunFormat, Field>> = {
  size: {
    read: (value) =>
      within(value, PDF_TEXT_RUN_SIZE_MIN_PT, PDF_TEXT_RUN_SIZE_MAX_PT) ? value : null,
  },
  colour: {
    read: (value) => (typeof value === 'string' && COLOUR.test(value) ? value.toLowerCase() : null),
  },
  underline: { read: (value) => (value === true ? true : null) },
  strike: { read: (value) => (value === true ? true : null) },
  script: { read: (value) => (typeof value === 'string' && SCRIPTS.has(value) ? value : null) },
  bold: { read: yesOrNo, either: true },
  italic: { read: yesOrNo, either: true },
  spacing: {
    read: (value) => (within(value, PDF_TEXT_SPACING_MIN, PDF_TEXT_SPACING_MAX) ? value : null),
    own: 0,
  },
  scale: {
    read: (value) => (within(value, PDF_TEXT_SCALE_MIN, PDF_TEXT_SCALE_MAX) ? value : null),
    own: 100,
  },
  font: {
    read: (value) =>
      MarkFonts.of(value) ??
      (typeof value === 'string' &&
      value.trim() &&
      value.length <= PDF_TEXT_FONT_NAME_MAX &&
      PRINTABLE.test(value)
        ? value
        : null),
  },
};

const BOX_FIELDS: Readonly<Record<keyof BoxFormat, Field>> = {
  align: { read: (value) => (typeof value === 'string' && ALIGNS.has(value) ? value : null) },
  lineSpacing: {
    read: (value) =>
      within(value, PDF_TEXT_LINE_SPACING_MIN, PDF_TEXT_LINE_SPACING_MAX) ? value : null,
  },
  before: {
    read: (value) => (within(value, 0, PDF_TEXT_PARAGRAPH_SPACING_MAX) ? value : null),
    own: 0,
  },
  after: {
    read: (value) => (within(value, 0, PDF_TEXT_PARAGRAPH_SPACING_MAX) ? value : null),
    own: 0,
  },
  fallback: { read: MarkFonts.of },
  moveX: {
    read: (value) =>
      within(value, -PDF_TEXT_BOX_PLACE_MAX_PT, PDF_TEXT_BOX_PLACE_MAX_PT) ? value : null,
    own: 0,
  },
  moveY: {
    read: (value) =>
      within(value, -PDF_TEXT_BOX_PLACE_MAX_PT, PDF_TEXT_BOX_PLACE_MAX_PT) ? value : null,
    own: 0,
  },
  width: {
    read: (value) =>
      within(value, PDF_TEXT_BOX_MIN_WIDTH_PT, PDF_TEXT_BOX_PLACE_MAX_PT) ? value : null,
  },
  turn: {
    read: (value) => (within(value, -180, 180) && value !== -180 ? value : null),
    own: 0,
    normal: halfTurn,
  },
};

/** A format read field by field: undefined where it holds nothing, null where a field is unknown or out of bounds. */
function parsed<F>(fields: Readonly<Record<string, Field>>, value: unknown): F | null | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) return null;
  const out: Record<string, unknown> = {};
  for (const [name, raw] of Object.entries(value)) {
    const field = fields[name];
    if (!field) return null;
    const read = field.read(raw);
    if (read === null || read === field.own) return null;
    out[name] = read;
  }
  return Object.keys(out).length > 0 ? (out as F) : undefined;
}

/** Numbers brought into their limits before they are checked: a patch is this person's own, never refused. */
const RUN_CLAMPS: Readonly<Partial<Record<keyof RunFormat, [number, number]>>> = {
  size: [PDF_TEXT_RUN_SIZE_MIN_PT, PDF_TEXT_RUN_SIZE_MAX_PT],
  spacing: [PDF_TEXT_SPACING_MIN, PDF_TEXT_SPACING_MAX],
  scale: [PDF_TEXT_SCALE_MIN, PDF_TEXT_SCALE_MAX],
};
const BOX_CLAMPS: Readonly<Partial<Record<keyof BoxFormat, [number, number]>>> = {
  lineSpacing: [PDF_TEXT_LINE_SPACING_MIN, PDF_TEXT_LINE_SPACING_MAX],
  before: [0, PDF_TEXT_PARAGRAPH_SPACING_MAX],
  after: [0, PDF_TEXT_PARAGRAPH_SPACING_MAX],
  moveX: [-PDF_TEXT_BOX_PLACE_MAX_PT, PDF_TEXT_BOX_PLACE_MAX_PT],
  moveY: [-PDF_TEXT_BOX_PLACE_MAX_PT, PDF_TEXT_BOX_PLACE_MAX_PT],
  width: [PDF_TEXT_BOX_MIN_WIDTH_PT, PDF_TEXT_BOX_PLACE_MAX_PT],
};

function patched<F extends object>(
  fields: Readonly<Record<string, Field>>,
  clamps: Readonly<Record<string, [number, number] | undefined>>,
  format: F | undefined,
  patch: object,
): F | undefined {
  const out: Record<string, unknown> = { ...format };
  for (const [name, raw] of Object.entries(patch) as [string, unknown][]) {
    const field = fields[name];
    if (!field || raw === undefined) continue;
    const bounds = clamps[name];
    const normal = typeof raw === 'number' && field.normal ? field.normal(raw) : raw;
    const value =
      typeof normal === 'number' && bounds ? clamp(normal, bounds[0], bounds[1]) : normal;
    const read = value === null || (value === false && !field.either) ? null : field.read(value);
    if (read === null || read === field.own) delete out[name];
    else out[name] = read;
  }
  return Object.keys(out).length > 0 ? (out as F) : undefined;
}

function same(one: object | undefined, other: object | undefined): boolean {
  const a = Object.entries(one ?? {});
  const b: Record<string, unknown> = { ...other };
  return a.length === Object.keys(b).length && a.every(([name, value]) => b[name] === value);
}

export const RunFormat = {
  /** A run's format: undefined where it holds none, null where it is malformed or outside its limits. */
  parse: (value: unknown): RunFormat | null | undefined => parsed<RunFormat>(RUN_FIELDS, value),
  /** The format with the patch's values set and its nulls taken away; undefined where nothing is left. */
  patch: (format: RunFormat | undefined, patch: RunFormatPatch): RunFormat | undefined =>
    patched(RUN_FIELDS, RUN_CLAMPS, format, patch),
  same: (one: RunFormat | undefined, other: RunFormat | undefined): boolean => same(one, other),
  /** How a run of this format is set, its fragment's own size `own`. */
  setting: (format: RunFormat | undefined, own: number): RunSetting => {
    const base = format?.size ?? own;
    const size = format?.script ? base * PDF_TEXT_SCRIPT_SIZE : base;
    const rise =
      format?.script === 'super'
        ? base * PDF_TEXT_SUPERSCRIPT_EM
        : format?.script === 'sub'
          ? -base * PDF_TEXT_SUBSCRIPT_EM
          : 0;
    return {
      size,
      rise,
      scale: (format?.scale ?? 100) / 100,
      spacing: ((format?.spacing ?? 0) / 1000) * size,
    };
  },
} as const;

export const BoxFormat = {
  parse: (value: unknown): BoxFormat | null | undefined => parsed<BoxFormat>(BOX_FIELDS, value),
  patch: (format: BoxFormat | undefined, patch: BoxFormatPatch): BoxFormat | undefined =>
    patched(BOX_FIELDS, BOX_CLAMPS, format, patch),
  same: (one: BoxFormat | undefined, other: BoxFormat | undefined): boolean => same(one, other),
  /** A turn in degrees taken into over -180 and up to 180, as a format holds it. */
  normalTurn: halfTurn,
} as const;
