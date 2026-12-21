// Where an inserted page came from (docs/specs/035-pdf-documents/live-editing-and-storage.md "The layout": An inserted
// page): a copy of a page of this document, by its page name; a blank page of a size in points; or a page of another
// PDF, by its blob's key and its place in that file (organising-pages.md "Inserting"). Pure: plain values, checked as
// they arrive, since they come from other people's browsers.
import { isBlobKey, type BlobKey } from '@livedoc/document';
import { PDF_MAX_PAGES, PDF_MAX_PAGE_POINTS, PDF_MIN_PAGE_POINTS } from './limits';
import { PageName } from './page-name';

/** An inserted page's `from`. */
export type PageSource =
  | { readonly page: PageName }
  | { readonly size: readonly [width: number, height: number] }
  | { readonly file: BlobKey; readonly index: number };

const isSide = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= PDF_MIN_PAGE_POINTS &&
  value <= PDF_MAX_PAGE_POINTS;

const isIndex = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < PDF_MAX_PAGES;

export const PageSource = {
  /** The source an entry's `from` holds; null where it holds none. */
  parse: (value: unknown): PageSource | null => {
    if (!value || typeof value !== 'object') return null;
    const from = value as { page?: unknown; size?: unknown; file?: unknown; index?: unknown };
    if ('page' in from) {
      const page = PageName.parse(from.page);
      return page ? { page } : null;
    }
    if ('file' in from)
      return isBlobKey(from.file) && isIndex(from.index)
        ? { file: from.file, index: from.index }
        : null;
    const [width, height, ...rest] = Array.isArray(from.size) ? (from.size as unknown[]) : [];
    return isSide(width) && isSide(height) && rest.length === 0 ? { size: [width, height] } : null;
  },
  /** A blank page's size, a side cut into the range a page may have. */
  blank: (width: number, height: number): PageSource => {
    const side = (points: number) =>
      Math.min(
        Math.max(Number.isFinite(points) ? points : 0, PDF_MIN_PAGE_POINTS),
        PDF_MAX_PAGE_POINTS,
      );
    return { size: [side(width), side(height)] };
  },
  /** The source as a plain value an entry holds: a copy, so the entry never shares an array with it. */
  entry: (from: PageSource): Record<string, unknown> =>
    'page' in from
      ? { page: from.page }
      : 'file' in from
        ? { file: from.file, index: from.index }
        : { size: [...from.size] },
} as const;
