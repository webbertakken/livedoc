// The watermark (docs/specs/034-text-documents/page-layout.md "Watermark"): the document's own mark, drawn behind the
// writing on every page. A file holds it in its headers, as each suite writes one; reading lifts it out of every header
// into the document, and writing places it into every header a section's pages show, making the empty ones it needs.
// Format-neutral: each format reads and makes the kept element that holds it (ooxml-watermark.ts, odf-watermark.ts).
import type { Block, Inline, KeptInline, Paragraph, SectionBreak } from './blocks';
import {
  HEADER_FOOTER_SLOTS,
  HeadersAndFooters,
  type HeaderFooter,
  type HeaderFooterSlot,
  type SectionHeaders,
} from './headers';
import type { PageSetup, Section } from './sections';
import type { TextDocument } from './text-document';
import { DocumentTabs } from './document-tabs';

export type WatermarkLayout = 'diagonal' | 'horizontal';

/** A text watermark: its words, font, size in points (absent is Auto, fitting the text width), colour, transparency. */
export type TextWatermark = {
  readonly kind: 'text';
  readonly text: string;
  readonly font: string;
  readonly size?: number;
  readonly bold?: true;
  readonly italic?: true;
  /** `#rrggbb`. */
  readonly colour: string;
  /** 0 (opaque) to 1 (clear). */
  readonly transparency: number;
  readonly layout: WatermarkLayout;
};

/**
 * An image watermark: its picture's media by key, its size at 100% in points (the picture's own size fitted to the text
 * area), its scale, and whether it is faded (Word's washout).
 */
export type ImageWatermark = {
  readonly kind: 'image';
  readonly media: string;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly faded?: true;
};

/** The document's one watermark: words or a picture, never both. */
export type Watermark = TextWatermark | ImageWatermark;

/** What each format's text watermark element is named from: Word's and LibreOffice's. */
export const WATERMARK_NAME_PREFIX = 'PowerPlusWaterMarkObject';
/** What each format's image watermark element is named from: Word's, which LibreOffice keeps. */
export const WATERMARK_IMAGE_NAME_PREFIX = 'WordPictureWatermark';

/** The panel's scales, as shares of the size at 100% (Google's). */
export const WATERMARK_SCALES = [0.5, 1, 1.5, 2, 5] as const;
/** The scales a file may hold, as shares (default). */
export const WATERMARK_SCALE_RANGE = { min: 0.01, max: 5 } as const;
/** Faded draws an image watermark as Word's washout: these adjustments, in percent, by the pictures' formula (default). */
export const WATERMARK_FADED = { brightness: 70, contrast: -70 } as const;
/** How near a shape's size must be to a scale step's to be read as that step (default). */
const SCALE_STEP_TOLERANCE = 0.01;

/** A new text watermark's look where LiveDoc makes one (default). */
export const WATERMARK_DEFAULTS = {
  font: 'Arial',
  colour: '#c0c0c0',
  transparency: 0.5,
  layout: 'diagonal',
} as const;

/**
 * The element that holds a watermark in a header, made for its section's page, centred on its text area; none when it
 * cannot be made (an image watermark whose bytes are not in hand).
 */
export type WatermarkElement = (watermark: Watermark, setup: PageSetup) => KeptInline | undefined;

/** Reads the watermark a kept element of a header holds, the header given; null when it holds none. */
export type WatermarkRead = (kept: Block | Inline, story: HeaderFooter) => Watermark | null;

const isWatermark = (xml: { readonly xml: string }) =>
  xml.xml.includes(WATERMARK_NAME_PREFIX) || xml.xml.includes(WATERMARK_IMAGE_NAME_PREFIX);

/** A size fitted within a box, keeping its ratio, never grown. */
const fitted = (own: Size, box: Size): Size => {
  const share = Math.min(1, box.width / own.width, box.height / own.height);
  return { width: roundPt(own.width * share), height: roundPt(own.height * share) };
};

export type Size = { readonly width: number; readonly height: number };

export const Watermarks = {
  /** A text watermark of these words in the default look. */
  text: (text: string): TextWatermark => ({ kind: 'text', text, ...WATERMARK_DEFAULTS }),
  /** An image watermark of this media at 100%, faded: its own size fitted to the text area (default). */
  image: (media: string, own: Size, textArea: Size): ImageWatermark => ({
    kind: 'image',
    media,
    ...fitted(own, textArea),
    scale: 1,
    faded: true,
  }),
  /**
   * An image watermark's size at 100% and scale, read from its shape's size: a scale step's when the shape is within 1%
   * of that step's size, else 100% at the shape's size (default).
   */
  sized: (
    shape: Size,
    own: Size,
    textArea: Size,
  ): Pick<ImageWatermark, 'width' | 'height' | 'scale'> => {
    const base = fitted(own, textArea);
    const step = WATERMARK_SCALES.find(
      (scale) =>
        Math.abs(shape.width - base.width * scale) <= base.width * scale * SCALE_STEP_TOLERANCE &&
        Math.abs(shape.height - base.height * scale) <= base.height * scale * SCALE_STEP_TOLERANCE,
    );
    return step === undefined
      ? { width: roundPt(shape.width), height: roundPt(shape.height), scale: 1 }
      : { ...base, scale: step };
  },
  /** It draws something: it has words, or a picture. */
  draws: (watermark: Watermark | undefined): watermark is Watermark =>
    watermark !== undefined &&
    (watermark.kind === 'image' ? watermark.media !== '' : watermark.text.trim() !== ''),
  /** The media key an image watermark holds; none for a text one. */
  mediaOf: (watermark: Watermark | undefined): string | undefined =>
    watermark?.kind === 'image' && watermark.media !== '' ? watermark.media : undefined,

  /**
   * The document with the first watermark its headers hold lifted out: `read` tells a kept element holding one; every
   * such element taken out of every header, and a header it leaves as one empty paragraph taken away.
   */
  lift: (document: TextDocument, read: WatermarkRead): TextDocument => {
    let found: Watermark | undefined;
    let story: HeaderFooter;
    const take = (kept: Block | Inline): boolean => {
      if (kept.type !== 'kept' || !isWatermark(kept.xml)) return false;
      const watermark = read(kept, story);
      if (!watermark) return false;
      found ??= watermark;
      return true;
    };
    const lift = (h: HeaderFooter): HeaderFooter | undefined => {
      story = h;
      let lifted = false;
      const blocks = h.blocks.flatMap((b): Block[] => {
        if (take(b)) {
          lifted = true;
          return [];
        }
        if (b.type !== 'paragraph') return [b];
        const inlines = b.inlines.filter((i) => !take(i));
        if (inlines.length === b.inlines.length) return [b];
        lifted = true;
        // A paragraph that held only the watermark goes with it.
        return inlines.length > 0 ? [{ ...b, inlines }] : [];
      });
      if (!lifted) return h;
      const next = { ...h, blocks };
      return HeadersAndFooters.isEmpty(next) ? undefined : next;
    };
    const headers = (own: SectionHeaders | undefined) => mapStories(own, lift);
    const section = <S extends Section>(s: S): S => withHeaders(s, headers(s.headers));
    const lifted: TextDocument = DocumentTabs.mapBodies(
      { ...document, section: section(document.section) },
      (body) => body.map((b) => (b.type === 'section' ? section(b) : b)),
    );
    if (!found) return document;
    return { ...lifted, watermark: found };
  },

  /**
   * Every kept element of a header that may hold a watermark, with its header: what a read looks at, in reading order.
   */
  candidates: (document: TextDocument): { kept: Block | Inline; story: HeaderFooter }[] => {
    const out: { kept: Block | Inline; story: HeaderFooter }[] = [];
    const look = (h: HeaderFooter): HeaderFooter => {
      for (const b of h.blocks) {
        if (b.type === 'kept' && isWatermark(b.xml)) out.push({ kept: b, story: h });
        if (b.type === 'paragraph')
          for (const i of b.inlines)
            if (i.type === 'kept' && isWatermark(i.xml)) out.push({ kept: i, story: h });
      }
      return h;
    };
    const section = (s: Section | SectionBreak) => void mapStories(s.headers, look);
    section(document.section);
    for (const b of DocumentTabs.blocks(document)) if (b.type === 'section') section(b);
    return out;
  },

  /**
   * The document with its watermark in every header its sections' pages show: a section's own, and an empty one made
   * where the first section shows none; a watermark without words or picture, or one `make` cannot make, places
   * nothing.
   */
  place: (document: TextDocument, make: WatermarkElement, normal: string): TextDocument => {
    const watermark = document.watermark;
    if (!Watermarks.draws(watermark)) return document;
    if (!make(watermark, document.section.setup)) return document;
    const holding = (h: HeaderFooter, setup: PageSetup): HeaderFooter => {
      // A paragraph of its own before the header's writing, as Word's building block is.
      const style = h.blocks.find((b) => b.type === 'paragraph')?.style ?? normal;
      const element = make(watermark, setup);
      return element ? { ...h, blocks: [ownParagraph(style, element), ...h.blocks] } : h;
    };
    const section = <S extends Section>(s: S, first: boolean): S => {
      const own = s.headers;
      const shown: HeaderFooterSlot[] = HEADER_FOOTER_SLOTS.filter(
        (slot) =>
          slot === 'default' ||
          (slot === 'first' && own?.differentFirst) ||
          (slot === 'even' && own?.differentOddEven),
      );
      // Its own headers, shown or not, as Word writes them; a slot it links keeps the previous section's, which holds
      // the watermark already; the first section links to none, so it is given the ones its pages show.
      const header: Partial<Record<HeaderFooterSlot, HeaderFooter>> = {};
      for (const slot of HEADER_FOOTER_SLOTS) {
        const story =
          own?.header?.[slot] ?? (first && shown.includes(slot) ? { blocks: [] } : undefined);
        if (story) header[slot] = holding(story, s.setup);
      }
      if (Object.keys(header).length === 0) return s;
      return withHeaders(s, { ...own, header });
    };
    return DocumentTabs.mapBodies(
      { ...document, section: section(document.section, true) },
      (body) => body.map((b) => (b.type === 'section' ? section(b, false) : b)),
    );
  },
} as const;

const ownParagraph = (style: string, element: KeptInline): Paragraph => ({
  type: 'paragraph',
  style,
  props: {},
  inlines: [element],
});

function mapStories(
  own: SectionHeaders | undefined,
  story: (h: HeaderFooter) => HeaderFooter | undefined,
): SectionHeaders | undefined {
  if (!own) return own;
  const kind = (set: SectionHeaders['header']) => {
    if (!set) return set;
    const out: Partial<Record<HeaderFooterSlot, HeaderFooter>> = {};
    for (const slot of HEADER_FOOTER_SLOTS) {
      const h = set[slot] && story(set[slot]);
      if (h) out[slot] = h;
    }
    return Object.keys(out).length > 0 ? out : undefined;
  };
  const { header, footer, ...rest } = own;
  const next: SectionHeaders = {
    ...rest,
    ...(kind(header) ? { header: kind(header) } : {}),
    ...(kind(footer) ? { footer: kind(footer) } : {}),
  };
  return Object.keys(next).length > 0 ? next : undefined;
}

function withHeaders<S extends Section | SectionBreak>(
  s: S,
  headers: SectionHeaders | undefined,
): S {
  const { headers: _, ...rest } = s;
  return (headers ? { ...rest, headers } : rest) as S;
}

// A character's width as a share of its height, for sizing the shape around the words (assumed).
const CHARACTER_SHARE = 0.6;
// Auto fills this share of the text width (default).
const AUTO_SHARE = 0.9;

/**
 * The shape's size in points, in the files and on the page: a text size's height, or Auto's across 90% of the text
 * width; an image's size at 100% times its scale.
 */
export function watermarkBox(watermark: Watermark, textWidth: number): Size {
  if (watermark.kind === 'image')
    return {
      width: roundPt(watermark.width * watermark.scale),
      height: roundPt(watermark.height * watermark.scale),
    };
  const characters = Math.max(1, [...watermark.text].length);
  if (watermark.size !== undefined) {
    const width = watermark.size * CHARACTER_SHARE * characters;
    return { width: roundPt(width), height: watermark.size };
  }
  const width = textWidth * AUTO_SHARE;
  return {
    width: roundPt(width),
    height: roundPt(Math.min(width / (CHARACTER_SHARE * characters), width / 2)),
  };
}

const roundPt = (n: number) => Math.round(n * 100) / 100;
