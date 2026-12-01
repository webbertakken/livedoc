// A person's reading of a PDF's threads (docs/specs/035-pdf-documents/comments.md "Threads": Unread, Seen, Mark as
// unread, where a person's read state and ticks are kept; "The comments panel": A tick): which comments they have seen
// in each thread and which threads they ticked. Theirs alone: kept in this browser by the document, never in the room,
// the file or the server. Pure, but for the two storage calls.
import type { PdfThread } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';

export type PdfReading = {
  /** Each thread's comments seen, by its mark's id. */
  readonly seen: Readonly<Record<string, readonly string[]>>;
  /** The threads ticked, by their marks' ids. */
  readonly ticked: readonly string[];
};

const EMPTY: PdfReading = { seen: {}, ticked: [] };

/** A comment the reader did not write: another's, or the file's (which has no key). */
const othersComments = (thread: PdfThread, selfKey: string) =>
  thread.comments.filter((c) => !c.author.key || c.author.key !== selfKey);

export const PdfReading = {
  empty: EMPTY,

  /** Whether the thread holds a comment of another's or the file's the reader has not seen. */
  isUnread: (reading: PdfReading, thread: PdfThread, selfKey: string): boolean => {
    const seen = reading.seen[thread.mark] ?? [];
    return othersComments(thread, selfKey).some((c) => !seen.includes(c.id));
  },

  /** Every comment of the thread seen; the same reading where nothing was new. */
  see: (reading: PdfReading, thread: PdfThread): PdfReading => {
    const seen = reading.seen[thread.mark] ?? [];
    const ids = thread.comments.map((c) => c.id);
    if (ids.every((id) => seen.includes(id))) return reading;
    return { ...reading, seen: { ...reading.seen, [thread.mark]: ids } };
  },

  /** Mark as unread: none of the thread's comments seen. */
  unsee: (reading: PdfReading, mark: string): PdfReading => {
    if (!(mark in reading.seen)) return reading;
    const { [mark]: _gone, ...seen } = reading.seen;
    return { ...reading, seen };
  },

  isTicked: (reading: PdfReading, mark: string): boolean => reading.ticked.includes(mark),

  /** A tick put on the thread, or taken back. */
  toggleTick: (reading: PdfReading, mark: string): PdfReading => ({
    ...reading,
    ticked: reading.ticked.includes(mark)
      ? reading.ticked.filter((m) => m !== mark)
      : [...reading.ticked, mark],
  }),

  /** Only the threads there are; the same reading where none went. */
  prune: (reading: PdfReading, marks: ReadonlySet<string>): PdfReading => {
    const seenGone = Object.keys(reading.seen).some((mark) => !marks.has(mark));
    const tickGone = reading.ticked.some((mark) => !marks.has(mark));
    if (!seenGone && !tickGone) return reading;
    return {
      seen: Object.fromEntries(Object.entries(reading.seen).filter(([mark]) => marks.has(mark))),
      ticked: reading.ticked.filter((mark) => marks.has(mark)),
    };
  },
} as const;

/** The one key a browser keeps every PDF's reading under. */
export const PDF_READING_KEY = 'livedoc:v2:pdf-reading';

/** (default) PDFs whose read state and ticks one browser keeps, the latest written (comments.md "Limits"). */
export const PDF_READING_DOCUMENTS_MAX = 50;

type Kept = Record<string, PdfReading & { readonly at: number }>;

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === 'string');

/** A document's reading as kept, or null where it is not one. */
function readingOf(value: unknown): (PdfReading & { at: number }) | null {
  if (typeof value !== 'object' || value === null) return null;
  const { seen, ticked, at } = value as Record<string, unknown>;
  if (typeof seen !== 'object' || seen === null || !isStrings(ticked) || typeof at !== 'number')
    return null;
  const entries = Object.entries(seen);
  if (!entries.every(([, ids]) => isStrings(ids))) return null;
  return { seen: Object.fromEntries(entries) as Record<string, string[]>, ticked, at };
}

function readKept(): Kept {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(PDF_READING_KEY) ?? '{}');
    if (typeof parsed !== 'object' || parsed === null) return {};
    const kept: Kept = {};
    for (const [document, value] of Object.entries(parsed)) {
      const reading = readingOf(value);
      if (reading) kept[document] = reading;
    }
    return kept;
  } catch {
    return {};
  }
}

/** A document's reading in this browser; an empty one where none is kept or storage cannot be read. */
export function readPdfReading(documentId: string): PdfReading {
  const kept = readKept()[documentId];
  return kept ? { seen: kept.seen, ticked: kept.ticked } : EMPTY;
}

/** Keeps a document's reading, the latest PDFs' alone; a write that fails keeps it for the visit, and says so. */
export function writePdfReading(documentId: string, reading: PdfReading, now = Date.now()): void {
  const kept: Kept = { ...readKept(), [documentId]: { ...reading, at: now } };
  const latest = Object.entries(kept)
    .sort(([, a], [, b]) => b.at - a.at)
    .slice(0, PDF_READING_DOCUMENTS_MAX);
  try {
    localStorage.setItem(PDF_READING_KEY, JSON.stringify(Object.fromEntries(latest)));
  } catch (error) {
    debugLog(`[pdf] reading-not-kept ${String(error)}`);
  }
}

// The readings this page holds, by document: read from this browser once, then held, so every reader of one document
// sees one reading and a change reaches them all.
const held = new Map<string, PdfReading>();
const listeners = new Set<() => void>();

export const pdfReadingStore = {
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** A document's reading: the same object until it changes. */
  get: (documentId: string): PdfReading => {
    const known = held.get(documentId);
    if (known) return known;
    const read = readPdfReading(documentId);
    held.set(documentId, read);
    return read;
  },
  /** Keeps a document's reading here and in this browser, and tells every reader; the same reading changes nothing. */
  set: (documentId: string, reading: PdfReading): void => {
    if (held.get(documentId) === reading) return;
    held.set(documentId, reading);
    writePdfReading(documentId, reading);
    for (const listener of listeners) listener();
  },
  /** Forgets what this page holds (tests). */
  reset: (): void => held.clear(),
} as const;
