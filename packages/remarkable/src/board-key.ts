// A board sent to the tablet as a PDF (docs/specs/020-import-export/remarkable-import.md "Notes on a board"): the page
// it is sent on, the canvas rectangle that page shows, and the key in the PDF's document information that names the
// board, so a notebook import of the annotated PDF lands its notes where they were written. `notebook send` writes the
// key; `notebook import` reads it back. One home for both, so they never drift.

/** The document-information entry that names the board a PDF came from (R9). */
export const LIVEDOC_BOARD_KEY = 'LiveDocBoard';

/** The page, in points: the reMarkable 2's screen (1404 by 1872) at its 226 dots an inch; the Paper Pro's is 3:4 too (R29). */
export const SENT_PAGE_POINTS = { width: 447.3, height: 596.4 } as const;

/** The picture on it, in pixels: about four a point, past the Paper Pro's 3.6, so the tablet never enlarges it (R21). */
export const SENT_PAGE_PIXELS = { width: 1800, height: 2400 } as const;

/** The page in the tablet's units, 226 to the inch (R32): a sent page's points times 226 / 72. */
export const SENT_PAGE_UNITS = { width: 1404, height: 1872 } as const;

/** The least canvas a page shows: one tablet unit a canvas px (R4), so a small board is not enlarged (R30). */
const SENT_RECT_MIN = SENT_PAGE_UNITS;

/** A page's width over its height. */
const PAGE_SHAPE = SENT_RECT_MIN.width / SENT_RECT_MIN.height;

/** A rectangle of the canvas, in canvas px. */
export type CanvasRect = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

/** What a sent board's PDF names: the document, the tab, and the canvas rectangle its page shows. */
export type BoardKey = {
  readonly v: 1;
  readonly documentId: string;
  readonly tabId: string;
  readonly rect: CanvasRect;
};

const twoDecimals = (n: number) => Math.round(n * 100) / 100;

/** The canvas rectangle a page shows: the drawing grown to the page's 3:4 about its centre, at least the minimum. */
export function sentBoardRect(drawing: CanvasRect): CanvasRect {
  const width = Math.max(drawing.width, drawing.height * PAGE_SHAPE, SENT_RECT_MIN.width);
  const height = width / PAGE_SHAPE;
  return {
    x: twoDecimals(drawing.x + drawing.width / 2 - width / 2),
    y: twoDecimals(drawing.y + drawing.height / 2 - height / 2),
    width: twoDecimals(width),
    height: twoDecimals(height),
  };
}

/** The key as its entry holds it: JSON, its fields in a fixed order. */
export function boardKeyText({ v, documentId, tabId, rect }: BoardKey): string {
  const { x, y, width, height } = rect;
  return JSON.stringify({ v, documentId, tabId, rect: { x, y, width, height } });
}

/** An id as the key carries it: printable, no spaces, at most a tab id's 128 characters. */
const KEY_ID = /^[\x21-\x7e]{1,128}$/;

const isId = (value: unknown): value is string => typeof value === 'string' && KEY_ID.test(value);
const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function rectOf(value: unknown): CanvasRect | null {
  if (typeof value !== 'object' || value === null) return null;
  const { x, y, width, height } = value as Record<string, unknown>;
  if (!isNumber(x) || !isNumber(y) || !isNumber(width) || !isNumber(height)) return null;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

/** The key an entry holds; null for anything that is not one (the entry is anyone's to write). */
export function readBoardKey(text: string): BoardKey | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const { v, documentId, tabId, rect } = value as Record<string, unknown>;
  const canvas = rectOf(rect);
  if (v !== 1 || !isId(documentId) || !isId(tabId) || !canvas) return null;
  return { v, documentId, tabId, rect: canvas };
}
