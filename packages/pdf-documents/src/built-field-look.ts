// A built field's Look (docs/specs/035-pdf-documents/building-fields.md "Properties": Look; live-editing-and-storage.md
// "The layout"): its border colour or none, line width and border style, fill or none, font, font size or auto, text
// colour and rotation in quarter turns. Its entry holds each only where it is not the new field's look. Pure.

/** The sizes the words of a field are offered in, in points; 0 is Auto. */
export const BUILT_FIELD_FONT_SIZES = [0, 6, 8, 9, 10, 11, 12, 14, 16, 18, 24, 36, 48, 72] as const;
export type BuiltFieldFontSize = (typeof BUILT_FIELD_FONT_SIZES)[number];

/** A border's line width in points: Thin, Medium, Thick. */
export const BUILT_FIELD_LINE_WIDTHS = [1, 2, 3] as const;
export type BuiltFieldLineWidth = (typeof BUILT_FIELD_LINE_WIDTHS)[number];

/** A border's style (ISO 32000-2, 12.5.4 `S`). */
export const BUILT_FIELD_BORDER_STYLES = [
  'solid',
  'dashed',
  'bevelled',
  'inset',
  'underline',
] as const;
export type BuiltFieldBorderStyle = (typeof BUILT_FIELD_BORDER_STYLES)[number];

/** The fonts a field's words are offered in: the standard faces of Helvetica, Times and Courier, by standard name. */
export const BUILT_FIELD_FONTS = [
  'Helvetica',
  'Helvetica-Bold',
  'Helvetica-Oblique',
  'Helvetica-BoldOblique',
  'Times-Roman',
  'Times-Bold',
  'Times-Italic',
  'Times-BoldItalic',
  'Courier',
  'Courier-Bold',
  'Courier-Oblique',
  'Courier-BoldOblique',
] as const;
export type BuiltFieldFont = (typeof BUILT_FIELD_FONTS)[number];

/** Each face's standard resource name, as Acrobat names it in a form's `DR`. */
export const BUILT_FIELD_FONT_RESOURCES: Readonly<Record<BuiltFieldFont, string>> = {
  Helvetica: 'Helv',
  'Helvetica-Bold': 'HeBo',
  'Helvetica-Oblique': 'HeOb',
  'Helvetica-BoldOblique': 'HeBi',
  'Times-Roman': 'TiRo',
  'Times-Bold': 'TiBo',
  'Times-Italic': 'TiIt',
  'Times-BoldItalic': 'TiBi',
  Courier: 'Cour',
  'Courier-Bold': 'CoBo',
  'Courier-Oblique': 'CoOb',
  'Courier-BoldOblique': 'CoBi',
};

/** A field's rotation in quarter turns, in degrees. */
export const BUILT_FIELD_ROTATIONS = [0, 90, 180, 270] as const;
export type BuiltFieldRotation = (typeof BUILT_FIELD_ROTATIONS)[number];

/** No border, or no fill. */
export const BUILT_FIELD_NO_COLOUR = 'none';

/** A built field's Look, each read whole: colours `#rrggbb`, a border or fill BUILT_FIELD_NO_COLOUR where none. */
export type BuiltFieldLook = {
  readonly border: string;
  readonly lineWidth: BuiltFieldLineWidth;
  readonly borderStyle: BuiltFieldBorderStyle;
  readonly fill: string;
  readonly font: BuiltFieldFont;
  readonly fontSize: BuiltFieldFontSize;
  readonly textColour: string;
  readonly rotation: BuiltFieldRotation;
};

/**
 * (default) A new field's look (building-fields.md "Properties"): a thin solid grey border, no fill, Helvetica 12
 * points, black, upright.
 */
export const BUILT_FIELD_LOOK: BuiltFieldLook = {
  border: '#999999',
  lineWidth: 1,
  borderStyle: 'solid',
  fill: BUILT_FIELD_NO_COLOUR,
  font: 'Helvetica',
  fontSize: 12,
  textColour: '#000000',
  rotation: 0,
};

/** A built field's Look as its entry holds it: each absent where it is the new field's. */
export type HeldLook = Partial<BuiltFieldLook>;

export const BUILT_FIELD_LOOK_KEYS = Object.keys(
  BUILT_FIELD_LOOK,
) as readonly (keyof BuiltFieldLook)[];

const COLOUR = /^#[0-9a-f]{6}$/;

const isColour = (value: unknown, orNone: boolean): boolean =>
  (typeof value === 'string' && COLOUR.test(value)) || (orNone && value === BUILT_FIELD_NO_COLOUR);

const isOneOf = (list: readonly (number | string)[], value: unknown): boolean =>
  (typeof value === 'number' || typeof value === 'string') && list.includes(value);

/** Whether each Look key an entry holds is one it may hold, never the new field's own value. */
const VALID: Readonly<Record<keyof BuiltFieldLook, (value: unknown) => boolean>> = {
  border: (value) => isColour(value, true),
  lineWidth: (value) => isOneOf(BUILT_FIELD_LINE_WIDTHS, value),
  borderStyle: (value) => isOneOf(BUILT_FIELD_BORDER_STYLES, value),
  fill: (value) => isColour(value, false),
  font: (value) => isOneOf(BUILT_FIELD_FONTS, value),
  fontSize: (value) => isOneOf(BUILT_FIELD_FONT_SIZES, value),
  textColour: (value) => isColour(value, false),
  rotation: (value) => isOneOf(BUILT_FIELD_ROTATIONS, value),
};

export const BuiltFieldLooks = {
  /** Whether a value is one a Look key may hold, the new field's own too. */
  valid: (key: keyof BuiltFieldLook, value: unknown): boolean =>
    value === BUILT_FIELD_LOOK[key] || VALID[key](value),
  /** The Look an entry holds; null where a key is malformed or holds the new field's own value. */
  held: (value: Readonly<Record<string, unknown>>): HeldLook | null => {
    const look: Record<string, unknown> = {};
    for (const key of BUILT_FIELD_LOOK_KEYS) {
      const held = value[key];
      if (held === undefined) continue;
      if (held === BUILT_FIELD_LOOK[key] || !VALID[key](held)) return null;
      look[key] = held;
    }
    return look;
  },
  /** A field's Look read whole: what it holds over the new field's. */
  of: (held: HeldLook): BuiltFieldLook =>
    Object.fromEntries(
      BUILT_FIELD_LOOK_KEYS.map((key) => [key, held[key] ?? BUILT_FIELD_LOOK[key]]),
    ) as BuiltFieldLook,
} as const;
