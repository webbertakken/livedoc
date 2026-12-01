// How a comments file's values are bounded on the way in (docs/specs/035-pdf-documents/comments.md "Import comments",
// security.md "Abuse cases"), whatever format they come in: numbers held within a page's reach, text cut at its bound.
import { PDF_MAX_COORDINATE } from './limits';

/** A number held within a page's reach of its origin; null where it is no finite number. */
export const withinReach = (n: number): number | null =>
  Number.isFinite(n) ? Math.max(-PDF_MAX_COORDINATE, Math.min(PDF_MAX_COORDINATE, n)) : null;

/** Text cut at `most` characters; null where there is none. */
export const cutText = (text: string | undefined | null, most: number): string | null =>
  text === undefined || text === null ? null : text.slice(0, most);
