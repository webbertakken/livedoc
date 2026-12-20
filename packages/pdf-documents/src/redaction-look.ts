// A redaction mark's look when applied (docs/specs/035-pdf-documents/redaction-and-protection.md "A redaction mark"):
// its fill, or none, and its overlay words with their font, size, colour, repeat and alignment. A value object, checked
// here for the mark that holds it, since a mark arrives from other people's browsers and from files.
import {
  PDF_OVERLAY_TEXT_MAX_CHARS,
  PDF_REDACTION_OVERLAY_SIZE_PT,
  PDF_TEXT_SIZE_MAX_PT,
  PDF_TEXT_SIZE_MIN_PT,
} from './limits';
import { MarkFonts } from './mark-fonts';

/** (default) A redaction's fill until another is chosen: black. */
export const REDACTION_FILL = '#000000';
/** (default) A redaction's overlay words' colour until another is chosen: white, on the black fill. */
export const REDACTION_OVERLAY_COLOUR = '#ffffff';

/** Where overlay words sit across their box; centre until chosen. */
export const OVERLAY_ALIGNS = ['left', 'centre', 'right'] as const;
export type OverlayAlign = (typeof OVERLAY_ALIGNS)[number];

/** A redaction's overlay: words drawn over its fill once it is applied. */
export type RedactionOverlay = {
  /** Never only spaces, at most `PDF_OVERLAY_TEXT_MAX_CHARS`. */
  readonly words: string;
  /** A family of the Font menu (`MARK_FONTS`); absent, Helvetica. */
  readonly font?: string;
  /** In points. */
  readonly size: number;
  /** `#rrggbb`. */
  readonly colour: string;
  /** Repeated to fill each box; absent, once. */
  readonly repeat?: true;
  /** Absent for centre. */
  readonly align?: Exclude<OverlayAlign, 'centre'>;
};

/** What a redaction mark draws once applied. */
export type RedactionLook = {
  /** `#rrggbb`; absent for none, which leaves the area blank. */
  readonly fill?: string;
  readonly overlay?: RedactionOverlay;
};

const COLOUR = /^#[0-9a-f]{6}$/;

const isColour = (value: unknown): value is string =>
  typeof value === 'string' && COLOUR.test(value);

const isSize = (value: unknown): value is number =>
  typeof value === 'number' && value >= PDF_TEXT_SIZE_MIN_PT && value <= PDF_TEXT_SIZE_MAX_PT;

/** An overlay as a mark holds it; undefined where it is none, null where it is no overlay. */
function overlayOf(value: unknown): RedactionOverlay | undefined | null {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.words !== 'string') return null;
  const words = v.words.slice(0, PDF_OVERLAY_TEXT_MAX_CHARS);
  if (!/\S/.test(words) || !isSize(v.size) || !isColour(v.colour)) return null;
  const aligned = v.align !== undefined && v.align !== null && v.align !== 'centre';
  if (aligned && !OVERLAY_ALIGNS.includes(v.align as OverlayAlign)) return null;
  const font = MarkFonts.of(v.font);
  return {
    words,
    ...(font ? { font } : {}),
    size: v.size,
    colour: v.colour,
    ...(v.repeat === true ? { repeat: true as const } : {}),
    ...(aligned ? { align: v.align as Exclude<OverlayAlign, 'centre'> } : {}),
  };
}

export const RedactionLook = {
  /** A new redaction's look until another is chosen: a black fill, no overlay. */
  first: (): RedactionLook => ({ fill: REDACTION_FILL }),

  /** Overlay words in the look they take until another is chosen; null for words that are only spaces. */
  overlay: (words: string): RedactionOverlay | null =>
    overlayOf({ words, size: PDF_REDACTION_OVERLAY_SIZE_PT, colour: REDACTION_OVERLAY_COLOUR }) ??
    null,

  /** The look a value holds, checked and bounded; null where any of it is not what a redaction's look holds. */
  parse: (v: Record<string, unknown>): RedactionLook | null => {
    const filled = v.fill !== undefined && v.fill !== null;
    if (filled && !isColour(v.fill)) return null;
    const overlay = overlayOf(v.overlay);
    if (overlay === null) return null;
    return {
      ...(filled ? { fill: v.fill as string } : {}),
      ...(overlay ? { overlay } : {}),
    };
  },
} as const;
