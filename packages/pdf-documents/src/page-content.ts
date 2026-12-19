// A replaced page's content (docs/specs/035-pdf-documents/live-editing-and-storage.md "The layout": A replaced page;
// organising-pages.md "Deleting, extracting and replacing"): the page of another PDF, by its blob's key and its place
// in that file, or a picture, as an added picture names one; each with the box and the turn the page was shown at as
// it was replaced, which the content is fitted to. Pure: plain values, checked as they arrive from other browsers.
import { isBlobKey, type BlobKey } from '@livedoc/document';
import { CustomStamp, type StampPicture } from './custom-stamp';
import { PDF_MAX_PAGES, PDF_PICTURE_MAX_SIDE_PX } from './limits';
import type { Box } from './mark';
import { PageBoxes } from './page-boxes';
import type { PageTurn } from './page-reading';

/** Where the content is fitted: the page's crop box as shown when replaced, in its own space, and its turn then. */
type Fitted = { readonly box: Box; readonly turn: PageTurn };

/** A replaced page's `content`. */
export type PageContent =
  | (Fitted & { readonly file: BlobKey; readonly index: number })
  | (Fitted & { readonly picture: StampPicture });

const TURNS: readonly unknown[] = [0, 90, 180, 270];

const isIndex = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < PDF_MAX_PAGES;

export const PageContent = {
  /** The content an entry's `content` holds; null where it holds none. */
  parse: (value: unknown): PageContent | null => {
    if (!value || typeof value !== 'object') return null;
    const held = value as Record<string, unknown>;
    const box = PageBoxes.parse(held.box);
    if (!box || !TURNS.includes(held.turn)) return null;
    const turn = held.turn as PageTurn;
    if ('file' in held)
      return isBlobKey(held.file) && isIndex(held.index)
        ? { file: held.file, index: held.index, box, turn }
        : null;
    const picture = CustomStamp.picture(held.picture, PDF_PICTURE_MAX_SIDE_PX);
    return picture ? { picture, box, turn } : null;
  },
  /** The content as a plain value an entry holds: a copy, so the entry never shares an array with it. */
  entry: (content: PageContent): Record<string, unknown> => {
    const fitted = { box: [...content.box], turn: content.turn };
    return 'file' in content
      ? { file: content.file, index: content.index, ...fitted }
      : { picture: { ...content.picture }, ...fitted };
  },
  /** The blob the content takes: the PDF's, or the picture's. */
  key: (content: PageContent): BlobKey => ('file' in content ? content.file : content.picture.key),
  /**
   * The pages replaced, by name, as one text, those whose blob `has` says is not to hand left out: two that differ
   * draw the pages differently. Empty where none is.
   */
  keyOf: (
    replaced: ReadonlyMap<string, PageContent>,
    has: (key: BlobKey) => boolean = () => true,
  ): string => {
    const drawn = [...replaced]
      .filter(([, content]) => has(PageContent.key(content)))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([name, content]) => [name, PageContent.entry(content)]);
    return drawn.length === 0 ? '' : JSON.stringify(drawn);
  },
} as const;
