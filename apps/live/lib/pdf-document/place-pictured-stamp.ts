// Placing a stamp with a picture (docs/specs/035-pdf-documents/custom-stamps.md "Placing one"; signing.md "Drawn
// signatures": Placing): its picture sent for the document first, the mark made once it is held, one step of the
// person's undo. A custom stamp's and a drawn signature's alike; what each says once placed is the caller's.
import type { BlobKey } from '@livedoc/document';
import type {
  Box,
  CustomStampRecord,
  PagePoint,
  PageReading,
  StampIdentity,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { addCustomStamp, type StampMade } from './pdf-stamp';
import { TOO_MANY_MARKS_COPY } from './pdf-surface-copy';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Pick<
  Extract<PdfDocumentOpen, { phase: 'ready' }>,
  'pages' | 'storedFile' | 'binding' | 'undo' | 'storedPages'
>;

export type PicturedStampPlacing = {
  readonly ready: Ready;
  readonly stamp: CustomStampRecord;
  // Its picture's bytes, read where they are kept.
  readonly bytes: () => Promise<Uint8Array<ArrayBuffer>>;
  // Sends a picture's bytes for the open document, held before the mark names them.
  readonly send: (key: BlobKey, bytes: Uint8Array<ArrayBuffer>) => Promise<void>;
  // `fit`: a signature field's box it is fitted into, else placed by the press.
  readonly where: {
    readonly index: number;
    readonly at: PagePoint;
    readonly reading: PageReading;
    readonly fit?: Box;
  };
  readonly by: { author: string; authorKey: string | null; identity?: StampIdentity };
  // Told once the mark is made; onFailed where its picture never arrived or the mark could not be written.
  readonly onPlaced: (made: StampMade) => void;
  readonly onFailed: (error: unknown) => void;
  readonly onProblem: (problem: string | null) => void;
};

/** Places it, answering the id of the mark made or null; the caller holds the wait for its picture so a second press
 *  places nothing more. */
export async function placePicturedStamp({
  ready,
  stamp,
  bytes,
  send,
  where,
  by,
  onPlaced,
  onFailed,
  onProblem,
}: PicturedStampPlacing): Promise<string | null> {
  const page = ready.pages[where.index];
  if (!page) return null;
  let made: StampMade;
  try {
    await send(stamp.picture.key, await bytes());
    made = ready.undo.step({ page: page.name }, () =>
      addCustomStamp(
        ready.binding.doc,
        {
          page: page.name,
          stored: { blob: ready.storedFile, pages: ready.storedPages.length },
          reading: where.reading,
          ...(where.fit ? { fit: where.fit } : {}),
        },
        stamp,
        where.at,
        { ...by, now: Date.now(), id: crypto.randomUUID() },
      ),
    );
  } catch (error) {
    onFailed(error);
    return null;
  }
  if (made.ok) {
    onProblem(null);
    onPlaced(made);
    return made.mark.id;
  }
  if (made.reason === 'pdf_too_many_marks') {
    debugLog('[pdf] limit-refused name=pdf_too_many_marks');
    onProblem(TOO_MANY_MARKS_COPY);
  } else debugLog(`[pdf] mark-refused name=${made.reason}`);
  return null;
}
