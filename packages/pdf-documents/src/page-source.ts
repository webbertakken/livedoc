// Where an inserted page came from (docs/specs/035-pdf-documents/live-editing-and-storage.md "The layout": An inserted
// page): a copy of a page of this document, by its page name, or a blank page of a size in points. Pure: plain values,
// checked as they arrive, since they come from other people's browsers.
import { PDF_MAX_PAGE_POINTS, PDF_MIN_PAGE_POINTS } from './limits';
import { PageName } from './page-name';

/** An inserted page's `from`. */
export type PageSource =
  { readonly page: PageName } | { readonly size: readonly [width: number, height: number] };

const isSide = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= PDF_MIN_PAGE_POINTS &&
  value <= PDF_MAX_PAGE_POINTS;

export const PageSource = {
  /** The source an entry's `from` holds; null where it holds none. */
  parse: (value: unknown): PageSource | null => {
    if (!value || typeof value !== 'object') return null;
    const from = value as { page?: unknown; size?: unknown };
    if ('page' in from) {
      const page = PageName.parse(from.page);
      return page ? { page } : null;
    }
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
} as const;
