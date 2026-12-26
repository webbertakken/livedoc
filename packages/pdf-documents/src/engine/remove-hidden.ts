// Remove hidden information (docs/specs/035-pdf-documents/redaction-and-protection.md "What each row reads and
// removes"), the search and the removal over a bake of the open file: the rows the writer reads
// (hidden-information-file.ts), and the rows drawn on pages, which the reader judges object by object
// (hidden-page-objects.ts) once each layer off is told so (hidden-layers-file.ts). Removing goes in steps, each
// written before the next reads it: what of a layer off is outside the pages' content, then marks flattened, then the
// pages' objects, then the writer's rows and every layer's marking, and last a whole save.
import {
  HIDDEN_KINDS,
  HiddenInformation,
  PICTURE_UNCUT,
  type HiddenFound,
  type HiddenRemoval,
  type HiddenRemovalRefusal,
  type HiddenRemoved,
} from '../hidden-information';
import { noteDrawn, writtenAlike, type PagesDrawn } from './drawn-alike';
import { flatten } from './flatten';
import { holdingMore, openCut } from './cut-pictures';
import { partlyShown } from './shown-pictures';
import type { JpegEncode } from './reduce-pictures';
import type { PdfEngineLog } from '../engine-contract';
import { findFileHidden, onPages, removeFileHidden } from './hidden-information-file';
import { flattenLayersOff, markLayersOff } from './hidden-layers-file';
import {
  PAGE_HIDDEN_KINDS,
  clipsTaken,
  findPageHidden,
  objectsToTake,
  takeObjects,
  type PageHiddenKind,
} from './hidden-page-objects';
import { keepDrawing } from './kept-drawing';
import { withReaderFile, type Pdfium } from './reader-file';
import { openWriter } from './writer';

/** The writer's save of `pdf`; null where it cannot write it. */
async function saved(pdf: Awaited<ReturnType<typeof openWriter>>): Promise<Uint8Array | null> {
  try {
    return (await pdf?.save()) ?? null;
  } catch {
    return null;
  }
}

/** What the search found in `bytes` (a bake of the open file), opened with `password`; null where it cannot be read. */
export async function findHidden(
  pdfium: Pdfium,
  bytes: Uint8Array,
  password: string | null,
): Promise<HiddenFound | null> {
  const pdf = await openWriter(bytes, password);
  if (!pdf) return null;
  const file = findFileHidden(pdf, bytes);
  const layers = markLayersOff(pdf);
  // The reader is told of the layers off only where there are any: it reads the bake as it is otherwise.
  const judged = layers.count > 0 ? await saved(pdf) : bytes;
  const read = judged
    ? withReaderFile(pdfium, judged, password, (reader) => ({
        pages: findPageHidden(reader),
        partly: partlyShown(reader),
      }))
    : null;
  if (!read) return null;
  const { pages, partly } = read;
  // A picture that shows only in part is cropped-off content too, on each page that draws it.
  for (const { places } of holdingMore(pdf, partly).values())
    for (const { page } of places) pages.croppedContent[page]! += 1;
  const drawn = Object.fromEntries(
    PAGE_HIDDEN_KINDS.map((kind) => [kind, onPages(pages[kind])]),
  ) as Record<PageHiddenKind, ReturnType<typeof onPages>>;
  const layerPages = pages.hiddenLayers.map((count, at) => count + (layers.perPage[at] ?? 0));
  return {
    ...HiddenInformation.none(),
    ...file,
    ...drawn,
    hiddenLayers: { count: layers.count, pages: onPages(layerPages).pages },
  };
}

/** `bytes` with the objects of the rows `kinds` taken out of its pages; null where one could not be, or be written. */
async function withoutPageHidden(
  pdfium: Pdfium,
  bytes: Uint8Array,
  kinds: ReadonlySet<PageHiddenKind>,
  password: string | null,
  log: PdfEngineLog,
): Promise<Uint8Array | null> {
  // Judged on the file as it is: what is white on it is hidden text, whatever colour stands in for its own after.
  const taking = withReaderFile(pdfium, bytes, password, (file) => {
    const gone = objectsToTake(file, kinds);
    return gone && { gone, clips: clipsTaken(file, gone) };
  });
  if (!taking) return null;
  const { gone, clips } = taking;
  if (gone.size === 0) return bytes;
  try {
    // saving.md "A page written anew": what the page still draws stays as it is.
    const kept = await keepDrawing(bytes as Uint8Array<ArrayBuffer>, {
      password,
      anew: (index) => gone.has(index),
      clipsTaken: (index) => clips.has(index),
      log,
    });
    const written = writtenAlike(pdfium, password, log, () =>
      withReaderFile(pdfium, kept.bytes, password, (file) => {
        const drawn: PagesDrawn = new Map();
        const isTaken = takeObjects(file, gone, (index, page) =>
          noteDrawn(drawn, file, index, page),
        );
        return isTaken ? { bytes: file.writtenWhole(), drawn } : null;
      }),
    );
    return written && written !== 'lost' ? await kept.restored(written) : null;
  } catch {
    return null;
  }
}

/**
 * `bytes` (a bake of the open file) with the rows ticked taken away, written whole; null where it cannot be read or
 * written. Marks to flatten are drawn into the pages first, as Flattening draws them.
 */
export async function removeHidden(
  pdfium: Pdfium,
  bytes: Uint8Array,
  removal: HiddenRemoval,
  password: string | null,
  {
    jpeg = null,
    log = () => {},
  }: { readonly jpeg?: JpegEncode | null; readonly log?: PdfEngineLog } = {},
): Promise<HiddenRemoved | HiddenRemovalRefusal | null> {
  const layers = removal.kinds.has('hiddenLayers');
  const onPage = new Set(PAGE_HIDDEN_KINDS.filter((kind) => removal.kinds.has(kind)));
  let source: Uint8Array | null = bytes;
  // What of a layer off is outside the pages' content goes before marks are drawn into the pages.
  if (layers) {
    const pdf = await openWriter(source, password);
    if (pdf) markLayersOff(pdf, true);
    source = await saved(pdf);
  }
  const flattening = removal.kinds.has('marks') && removal.marks === 'flatten';
  const flat = flattening && source ? await flatten(source, 'marks', password) : null;
  if (flattening) source = flat?.bytes ?? null;
  if (source && onPage.size > 0)
    source = await withoutPageHidden(pdfium, source, onPage, password, log);
  let pdf = source ? await openWriter(source, password) : null;
  if (source && onPage.has('croppedContent')) {
    const cut = await openCut(pdfium, source, password, jpeg);
    if (!cut.ok) {
      log(`[pdf] picture-cut-failed why=${cut.why}`);
      return cut.why === 'unwritten' ? null : PICTURE_UNCUT;
    }
    if (cut.count > 0) log(`[pdf] pictures-cut count=${cut.count}`);
    pdf = cut.pdf;
  }
  if (!pdf) return null;
  if (layers) flattenLayersOff(pdf);
  removeFileHidden(pdf, removal.kinds, removal);
  const written = await saved(pdf);
  return written
    ? {
        bytes: written as Uint8Array<ArrayBuffer>,
        kinds: HIDDEN_KINDS.filter(
          (kind) => removal.kinds.has(kind) || HiddenInformation.always(kind),
        ),
        flattened: flat?.markIds ?? [],
      }
    : null;
}
