// File > Download > PDF (docs/specs/035-pdf-documents/files-print-and-sync.md "Downloading"; saving.md "An unchanged
// file"): the bake, every live change in the file, made in the browser that asks for it. A PDF nobody changed is its
// stored file itself: no engine touches it. Its recognised words are left out unless asked (scans.md "Writing it into
// the file").
import type * as Y from 'yjs';
import { downloadFileName } from '@livedoc/office-packages';
import type { BlobKey } from '@livedoc/document';
import {
  PdfLiveChanges,
  pdfDigest,
  type BakeGuard,
  type BakeRefusal,
  type PdfEngine,
  UNTITLED_PDF,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';

export type PdfDownload =
  | {
      ok: true;
      kind: 'unchanged' | 'addition' | 'rewrite';
      bytes: Uint8Array<ArrayBuffer>;
      fileName: string;
    }
  | { ok: false; refusal: BakeRefusal; guard?: BakeGuard };

/** "This PDF couldn't be written. Your changes are safe." (saving.md "Errors"). */
export const BAKE_FAILED_COPY = "This PDF couldn't be written. Your changes are safe.";

/** A copy that was to hold no comment still said one (files-print-and-sync.md "Taken out of the file", default). */
export const COMMENTS_LEFT_COPY =
  "A comment couldn't be taken out of this PDF, so it wasn't written. Your changes are safe.";

/** A mark's face did not load (marks.md "Loading"). */
export const FACES_FAILED_COPY =
  "Some of this PDF's marks need a font that didn't load. Check your connection, then try again. Your changes are safe.";

/** A custom stamp's picture could not be read (custom-stamps.md "Errors"). */
export const PICTURES_FAILED_COPY =
  "Some of this PDF's stamps need a picture that couldn't be read. Check your connection, then try again. Your changes are safe.";

/** What each guard says as its Details (editing-text.md "Guards"). */
const GUARD_DETAILS: Readonly<Record<BakeGuard['reason'], string>> = {
  pixels: 'Other parts of the page would look different.',
  colours: 'Something on it would lose its colour.',
  readback: 'The edited text would read back differently.',
};

/**
 * A page that failed a guard (editing-text.md "Guards"): the page named, which guard as its Details, the edit kept.
 */
export const pdfEditGuardProblem = ({ page, reason }: BakeGuard): string =>
  `Page ${page} couldn't be written without changing other parts of it. ${GUARD_DETAILS[reason]} Your changes are safe.`;

/** What a person is told of a bake that was not handed out. */
export const bakeProblemOf = ({
  refusal,
  guard,
}: {
  refusal: BakeRefusal;
  guard?: BakeGuard;
}): string =>
  guard
    ? pdfEditGuardProblem(guard)
    : refusal === 'faces-unavailable'
      ? FACES_FAILED_COPY
      : refusal === 'pictures-unavailable'
        ? PICTURES_FAILED_COPY
        : BAKE_FAILED_COPY;

/** Reads a picture a mark names, by its key, from where the document holds it. */
export type ReadPicture = (key: BlobKey) => Promise<Uint8Array<ArrayBuffer>>;

/**
 * The pictures the live changes `update` names (a custom stamp's, a placed picture's), each read by its key
 * (custom-stamps.md "Placing one": a bake is handed each). They are read for the very changes the bake is handed, so a
 * picture added while they are read is in neither. One that cannot be read is left out, so the bake refuses by name
 * rather than write a stamp without it.
 */
export async function bakePictures(
  update: Uint8Array,
  read: ReadPicture | undefined,
): Promise<ReadonlyMap<string, Uint8Array>> {
  if (!read) return new Map();
  const keys = pdfDigest(PdfLiveChanges.load([update])).blobKeys;
  if (keys.length === 0) return new Map();
  const pairs = await Promise.all(
    keys.map(async (key) => {
      try {
        return [[key, await read(key)] as const];
      } catch (error) {
        debugLog(`[pdf] picture-read-failed key=${key.slice(0, 8)}`, String(error));
        return [];
      }
    }),
  );
  return new Map(pairs.flat());
}

/** How many pages standing hold recognised words (scans.md "Writing it into the file"): a download asks about them. */
export function recognisedPagesOf(doc: Y.Doc | null): number {
  if (!doc) return 0;
  const places = PdfLiveChanges.pagePlaces(doc);
  return [...PdfLiveChanges.recognised(doc).keys()].filter((page) => !places.get(page)?.deleted)
    .length;
}

export async function bakeForDownload(deps: {
  engine: Pick<PdfEngine, 'bake'>;
  /** The live changes; null where none were loaded (a PDF that could not be read). */
  doc: Y.Doc | null;
  documentName: string;
  /** The stored file's bytes, read again from where they are held. */
  readStored: () => Promise<Uint8Array<ArrayBuffer>>;
  /** A picture its marks name, read from where the document holds it. */
  readPicture?: ReadPicture;
  /** Whether the recognised words are written in: a download leaves them out unless asked. */
  recognised?: boolean;
}): Promise<PdfDownload> {
  const started = Date.now();
  const fileName = downloadFileName(deps.documentName, 'pdf', UNTITLED_PDF);
  if (!deps.doc || PdfLiveChanges.isEmpty(deps.doc)) {
    const bytes = await deps.readStored();
    debugLog(`[pdf] baked kind=unchanged bytes=${bytes.byteLength} ms=${Date.now() - started}`);
    return { ok: true, kind: 'unchanged', bytes, fileName };
  }
  const update = PdfLiveChanges.encode(deps.doc);
  const baked = await deps.engine.bake(update, await bakePictures(update, deps.readPicture), {
    recognised: deps.recognised === true,
  });
  if (!baked.ok) {
    debugLog(`[pdf] bake-refused reason=${baked.refusal}`);
    return baked;
  }
  debugLog(
    `[pdf] baked kind=${baked.kind} bytes=${baked.bytes.byteLength} ms=${Date.now() - started} where=browser`,
  );
  // What an addition could not place is counted, never dropped silently (saving.md "Addition or rewrite").
  if (baked.anchorsLost > 0) debugLog(`[pdf] anchors-lost count=${baked.anchorsLost}`);
  if (baked.fieldsLost > 0) debugLog(`[pdf] fields-lost count=${baked.fieldsLost}`);
  return { ok: true, kind: baked.kind, bytes: baked.bytes, fileName };
}
