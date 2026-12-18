// A link's look (docs/specs/035-pdf-documents/objects.md "Links": Look, Link properties, Its look as read): invisible,
// held as no look, or a visible rectangle with its line's colour, width and style. Read from an added link's entry
// (live-editing-and-storage.md "The layout": An added link), and from a link of the file by its border. Pure.
import { PDF_LINK_LINE_WIDTHS_PT } from './limits';

/** A visible link's line width, as Link properties names it. */
export type LinkLineWidth = keyof typeof PDF_LINK_LINE_WIDTHS_PT;

/** A visible link's line style. */
export type LinkLineStyle = 'solid' | 'dashed' | 'underline';

/** A visible link's look; a link with none is invisible. */
export type LinkLook = {
  /** Its line's colour, `#rrggbb`. */
  readonly line: string;
  readonly lineWidth: LinkLineWidth;
  readonly lineStyle: LinkLineStyle;
};

/** A link of the file's border, as the reader reads it. */
export type LinkBorderRead = {
  readonly width: number;
  readonly style: LinkLineStyle;
  /** Its `C`, `#rrggbb`; null where it names none. */
  readonly colour: string | null;
};

export const LINK_LINE_WIDTHS: readonly LinkLineWidth[] = ['thin', 'medium', 'thick'];
export const LINK_LINE_STYLES: readonly LinkLineStyle[] = ['solid', 'dashed', 'underline'];

const COLOUR = /^#[0-9a-f]{6}$/;
const BLACK = '#000000';

const isWidth = (value: unknown): value is LinkLineWidth =>
  LINK_LINE_WIDTHS.includes(value as LinkLineWidth);
const isStyle = (value: unknown): value is LinkLineStyle =>
  LINK_LINE_STYLES.includes(value as LinkLineStyle);

export const LinkLook = {
  /** A link made visible: black, thin and solid until chosen otherwise (objects.md "Links": Link properties). */
  VISIBLE: { line: BLACK, lineWidth: 'thin', lineStyle: 'solid' } as LinkLook,

  /** The look an entry's `line`, `lineWidth` and `lineStyle` hold; null where it holds none, or any is malformed. */
  parse: (entry: { readonly [key: string]: unknown }): LinkLook | null => {
    const { line, lineWidth, lineStyle } = entry;
    return typeof line === 'string' && COLOUR.test(line) && isWidth(lineWidth) && isStyle(lineStyle)
      ? { line, lineWidth, lineStyle }
      : null;
  },

  /** A width's points. */
  widthPt: (width: LinkLineWidth): number => PDF_LINK_LINE_WIDTHS_PT[width],

  /**
   * A link of the file's look by its border: invisible at no width, else the nearest width, its style and its colour,
   * black where it names none.
   */
  ofBorder: ({ width, style, colour }: LinkBorderRead): LinkLook | null => {
    if (!Number.isFinite(width) || width <= 0) return null;
    const lineWidth = LINK_LINE_WIDTHS.reduce((best, each) =>
      Math.abs(PDF_LINK_LINE_WIDTHS_PT[each] - width) <
      Math.abs(PDF_LINK_LINE_WIDTHS_PT[best] - width)
        ? each
        : best,
    );
    return {
      line: colour !== null && COLOUR.test(colour) ? colour : BLACK,
      lineWidth,
      lineStyle: style,
    };
  },
} as const;
