// Remove hidden information (docs/specs/035-pdf-documents/redaction-and-protection.md "What each row reads and
// removes"), the search and the removal over a bake of the open file: the rows the writer reads
// (hidden-information-file.ts), and the rows drawn on pages, which the reader judges object by object
// (hidden-page-objects.ts) once each layer off is told so (hidden-layers-file.ts). Removing goes in steps, each
// written before the next reads it: what of a layer off is outside the pages' content, then marks flattened, then the
// pages' objects, then the writer's rows and every layer's marking, and last a whole save.
import {
  HIDDEN_KINDS,
  HiddenInformation,
  type HiddenFound,
  type HiddenRemoval,
  type HiddenRemoved,
} from '../hidden-information';
import { flatten } from './flatten';
import { findFileHidden, onPages, removeFileHidden } from './hidden-information-file';
import { flattenLayersOff, markLayersOff } from './hidden-layers-file';
import {
  PAGE_HIDDEN_KINDS,
  findPageHidden,
  removePageHidden,
  type PageHiddenKind,
} from './hidden-page-objects';
import { ReaderFile, type Pdfium } from './reader-file';
import { openWriter } from './writer';

/** `bytes` opened by the reader for as long as `read` runs; null where it does not open them. */
function withReaderFile<T>(
  pdfium: Pdfium,
  bytes: Uint8Array,
  password: string | null,
  read: (file: ReaderFile) => T,
): T | null {
  const file = new ReaderFile(pdfium);
  try {
    if (!file.load(bytes, password ?? '')) return null;
    file.count = pdfium.FPDF_GetPageCount(file.doc);
    return read(file);
  } finally {
    file.close();
  }
}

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
  const pages = judged
    ? withReaderFile(pdfium, judged, password, (reader) => findPageHidden(reader))
    : null;
  if (!pages) return null;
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

/**
 * `bytes` (a bake of the open file) with the rows ticked taken away, written whole; null where it cannot be read or
 * written. Marks to flatten are drawn into the pages first, as Flattening draws them.
 */
export async function removeHidden(
  pdfium: Pdfium,
  bytes: Uint8Array,
  removal: HiddenRemoval,
  password: string | null,
): Promise<HiddenRemoved | null> {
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
  if (source && onPage.size > 0) {
    const read: Uint8Array = source;
    source = withReaderFile(pdfium, read, password, (file) => {
      if (removePageHidden(file, onPage) === null) return null;
      try {
        return file.writtenWhole();
      } catch {
        return null;
      }
    });
  }
  const pdf = source ? await openWriter(source, password) : null;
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
