// A field of the file's Look as read (docs/specs/035-pdf-documents/building-fields.md "A field of the file": Look):
// its widget's `MK` `BC`, `BG` and `R`, its `BS` width and style, and its `DA`'s font, size and colour, shown on the
// panel's choices. A font, a size or a line width the panel does not offer is the panel's nearest, with what the file
// has kept apart to show as one more choice. Pure: the engine hands the keys it read.
import {
  BUILT_FIELD_FONT_RESOURCES,
  BUILT_FIELD_FONT_SIZES,
  BUILT_FIELD_LINE_WIDTHS,
  BUILT_FIELD_LOOK,
  BUILT_FIELD_NO_COLOUR,
  BUILT_FIELD_ROTATIONS,
  type BuiltFieldBorderStyle,
  type BuiltFieldFont,
  type BuiltFieldLook,
} from './built-field-look';

/** The look keys of a widget as the file holds them; each absent where the file has none. */
export type FileFieldLookKeys = {
  // `MK` `BC` and `BG`: a colour's parts, 1 grey, 3 RGB or 4 CMYK, each 0 to 1; empty for none.
  readonly bc?: readonly number[];
  readonly bg?: readonly number[];
  // `MK` `R`, in degrees.
  readonly r?: number;
  // `BS` `W` (or `Border`'s third), in points, and `BS` `S`.
  readonly width?: number;
  readonly style?: string;
  // The `DA` that holds for it: its own, its field's or the form's.
  readonly da?: string;
  // The base name of the `DR` font its `DA` names, where the form holds one.
  readonly baseFont?: string;
};

/** What the file has that the panel does not offer, as a person reads it: "Calibri", "10.5 pt", "Mark", "Number". */
export type FileFieldTheFiles = Partial<
  Record<'font' | 'fontSize' | 'lineWidth' | 'glyph' | 'format' | 'datePattern', string>
>;

/** A file's field's look on the panel's choices, and what of it the panel does not offer. */
export type FileFieldLook = { readonly look: BuiltFieldLook; readonly theFiles: FileFieldTheFiles };

const STYLES: Readonly<Record<string, BuiltFieldBorderStyle>> = {
  S: 'solid',
  D: 'dashed',
  B: 'bevelled',
  I: 'inset',
  U: 'underline',
};

/** Each standard resource name's face: "TiRo" is Times-Roman. */
const BY_RESOURCE = new Map(
  Object.entries(BUILT_FIELD_FONT_RESOURCES).map(([font, name]) => [name, font as BuiltFieldFont]),
);

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const hex = (parts: readonly number[]) =>
  `#${parts
    .map((part) =>
      Math.round(clamp(part) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/** A colour's parts as the RGB it draws (ISO 32000-2, 8.6.4): grey, RGB or CMYK; null for none or malformed. */
function colourOf(parts: readonly number[]): string | null {
  switch (parts.length) {
    case 1:
      return hex([parts[0]!, parts[0]!, parts[0]!]);
    case 3:
      return hex(parts);
    case 4: {
      const [c, m, y, k] = parts.map(clamp) as [number, number, number, number];
      return hex([(1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k)]);
    }
    default:
      return null;
  }
}

/** The offered value nearest `n`, the first of two as near. */
const nearest = <T extends number>(offered: readonly T[], n: number): T =>
  offered.reduce((best, each) => (Math.abs(each - n) < Math.abs(best - n) ? each : best));

/** A number as a person reads it, to two places at most. */
const points = (n: number) => `${Number(n.toFixed(2))} pt`;

/** A `DA`'s font name, size and colour parts; each absent where it says none. */
function readDa(da: string): { name?: string; size?: number; colour?: number[] } {
  const tokens = da.trim().split(/\s+/);
  const read: { name?: string; size?: number; colour?: number[] } = {};
  tokens.forEach((token, at) => {
    const operands = (count: number) => tokens.slice(at - count, at).map(Number);
    if (token === 'Tf' && at >= 2 && tokens[at - 2]!.startsWith('/')) {
      const size = Number(tokens[at - 1]);
      read.name = tokens[at - 2]!.slice(1);
      if (Number.isFinite(size) && size >= 0) read.size = size;
    }
    const count = token === 'g' ? 1 : token === 'rg' ? 3 : token === 'k' ? 4 : 0;
    if (count > 0 && at >= count && operands(count).every(Number.isFinite))
      read.colour = operands(count);
  });
  return read;
}

/**
 * A face of the twelve by a font's base name, Arial taken as Helvetica, as readers take it; null where it is of
 * another family. A subset's tag ("ABCDEF+") is not its name.
 */
function faceOf(baseFont: string): BuiltFieldFont | null {
  const bold = /bold|black|heavy/i.test(baseFont);
  const slanted = /italic|oblique/i.test(baseFont);
  const family = /^(helvetica|arial)/i.test(baseFont)
    ? 'Helvetica'
    : /^times/i.test(baseFont)
      ? 'Times'
      : /^courier/i.test(baseFont)
        ? 'Courier'
        : null;
  if (!family) return null;
  const slant = family === 'Times' ? 'Italic' : 'Oblique';
  const style = bold ? (slanted ? `Bold${slant}` : 'Bold') : slanted ? slant : '';
  const face = style ? `${family}-${style}` : family === 'Times' ? 'Times-Roman' : family;
  // Every family and style named here is one of the twelve.
  return face as BuiltFieldFont;
}

export const FileFieldLooks = {
  /**
   * A widget's look as read (building-fields.md "A field of the file": Look): a border only where `BC` is and its
   * width is more than 0, grey and CMYK as the RGB they draw; Helvetica, Auto and black where the `DA` says none.
   */
  read: (keys: FileFieldLookKeys): FileFieldLook => {
    const theFiles: { -readonly [K in keyof FileFieldTheFiles]: string } = {};
    const width = keys.width ?? 1;
    const border = keys.bc && width > 0 ? colourOf(keys.bc) : null;
    const lineWidth = nearest(BUILT_FIELD_LINE_WIDTHS, width);
    if (border && lineWidth !== width) theFiles.lineWidth = points(width);
    const da = readDa(keys.da ?? '');
    const named = keys.baseFont?.replace(/^[A-Z]{6}\+/, '');
    const font =
      (named ? faceOf(named) : null) ?? (da.name ? (BY_RESOURCE.get(da.name) ?? null) : null);
    if (!font && (named || da.name)) theFiles.font = named ?? da.name!;
    const size = da.size ?? 0;
    const fontSize = nearest(BUILT_FIELD_FONT_SIZES, size);
    if (fontSize !== size) theFiles.fontSize = points(size);
    const rotation = BUILT_FIELD_ROTATIONS.find(
      (turn) => turn === (((keys.r ?? 0) % 360) + 360) % 360,
    );
    return {
      look: {
        border: border ?? BUILT_FIELD_NO_COLOUR,
        lineWidth,
        borderStyle: STYLES[keys.style ?? 'S'] ?? 'solid',
        fill: (keys.bg && colourOf(keys.bg)) ?? BUILT_FIELD_NO_COLOUR,
        font: font ?? BUILT_FIELD_LOOK.font,
        fontSize,
        textColour: (da.colour && colourOf(da.colour)) ?? BUILT_FIELD_LOOK.textColour,
        rotation: rotation ?? 0,
      },
      theFiles,
    };
  },
} as const;
