// A path's look (docs/specs/035-pdf-documents/objects.md "Shapes": Restyle): its outline's colour, its inside's
// colour, its width, its line style and its opacity, as the engine reads them; and a restyle, what an object's entry
// holds over them, each property absent where the file's own stands. Pure; plain values, checked as they arrive from
// other people's browsers.
import { PDF_MARK_WIDTH_MAX_PT, PDF_MARK_WIDTH_MIN_PT } from './limits';
import { LINE_STYLES, type LineStyle } from './mark';
import { MarkDrawing } from './mark-drawing';

/** A colour as `#rrggbb`. */
const COLOUR = /^#[0-9a-f]{6}$/;
/** (default) The least opacity a restyle sets: a mark's. */
const OPACITY_MIN = 0.1;
/** How near a dash must come to a pattern's step to be read as it, in points. */
const DASH_NEAR_PT = 0.01;

/** A colour a restyle sets as `#rrggbb`, or `none`: the outline or the inside taken away. */
export type ShapeColour = string;

/** A path's look as read: a colour absent where it is not drawn; `fill` a pattern where it is not a plain colour. */
export type ShapeLook = {
  readonly stroke?: string;
  /** `#rrggbb`, or `pattern` where it is no plain colour. */
  readonly fill?: string;
  readonly lineWidth: number;
  /** Absent where its dashes are none of the marks' patterns. */
  readonly lineStyle?: LineStyle;
  readonly opacity: number;
};

/** What an object's entry holds over its look, each property absent where the file's own stands. */
export type ShapeRestyle = {
  readonly stroke?: ShapeColour;
  readonly fill?: ShapeColour;
  readonly lineWidth?: number;
  readonly lineStyle?: LineStyle;
  readonly opacity?: number;
};

/** A restyle's properties, in the order the layout names them. */
export const SHAPE_RESTYLE_KEYS = [
  'stroke',
  'fill',
  'lineWidth',
  'lineStyle',
  'opacity',
] as const satisfies readonly (keyof ShapeRestyle)[];

const colour = (value: unknown): value is ShapeColour =>
  value === 'none' || (typeof value === 'string' && COLOUR.test(value));

const twoDigits = (channel: number) =>
  Math.max(0, Math.min(255, Math.round(channel)))
    .toString(16)
    .padStart(2, '0');

export const ShapeLook = {
  /** A colour of the engine's channels, 0 to 255 each, as `#rrggbb`. */
  hex: (red: number, green: number, blue: number): string =>
    `#${twoDigits(red)}${twoDigits(green)}${twoDigits(blue)}`,

  /** A colour's channels, 0 to 255 each. */
  channels: (hex: string): [number, number, number] => [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ],

  /** The line style whose pattern a path's dashes are at `width`: solid for none; undefined where none is. */
  styleOf: (dashes: readonly number[], width: number): LineStyle | undefined =>
    LINE_STYLES.find((style) => {
      const pattern = MarkDrawing.pattern(style, width);
      return (
        pattern.length === dashes.length &&
        pattern.every((step, at) => Math.abs(step - dashes[at]!) <= DASH_NEAR_PT)
      );
    }),

  /**
   * A restyle as an entry holds it; empty where it holds none; null where a property is outside its limits. `widths`:
   * the least and the most its line may be wide, in points.
   */
  parse: (
    value: Record<string, unknown>,
    widths: readonly [number, number] = [PDF_MARK_WIDTH_MIN_PT, PDF_MARK_WIDTH_MAX_PT],
  ): ShapeRestyle | null => {
    const { stroke, fill, lineWidth, lineStyle, opacity } = value;
    if (stroke !== undefined && !colour(stroke)) return null;
    if (fill !== undefined && !colour(fill)) return null;
    if (
      lineWidth !== undefined &&
      !(typeof lineWidth === 'number' && lineWidth >= widths[0] && lineWidth <= widths[1])
    )
      return null;
    if (lineStyle !== undefined && !LINE_STYLES.includes(lineStyle as LineStyle)) return null;
    if (
      opacity !== undefined &&
      !(typeof opacity === 'number' && opacity >= OPACITY_MIN && opacity <= 1)
    )
      return null;
    const restyle: { -readonly [K in keyof ShapeRestyle]: ShapeRestyle[K] } = {};
    if (stroke !== undefined) restyle.stroke = stroke;
    if (fill !== undefined) restyle.fill = fill;
    if (lineWidth !== undefined) restyle.lineWidth = lineWidth;
    if (lineStyle !== undefined) restyle.lineStyle = lineStyle as LineStyle;
    if (opacity !== undefined) restyle.opacity = opacity;
    return restyle;
  },

  /** Whether a restyle holds anything. */
  isNone: (restyle: ShapeRestyle | undefined): boolean =>
    !restyle || SHAPE_RESTYLE_KEYS.every((key) => restyle[key] === undefined),

  /** A look as a restyle leaves it: what it sets over what was read. */
  restyled: (look: ShapeLook, restyle: ShapeRestyle | undefined): ShapeLook => {
    if (!restyle) return look;
    const { stroke, fill, lineWidth, lineStyle, opacity } = restyle;
    const out: { -readonly [K in keyof ShapeLook]: ShapeLook[K] } = { ...look };
    if (stroke === 'none') delete out.stroke;
    else if (stroke) out.stroke = stroke;
    if (fill === 'none') delete out.fill;
    else if (fill) out.fill = fill;
    if (lineWidth !== undefined) out.lineWidth = lineWidth;
    if (lineStyle !== undefined) out.lineStyle = lineStyle;
    if (opacity !== undefined) out.opacity = opacity;
    return out;
  },
} as const;
