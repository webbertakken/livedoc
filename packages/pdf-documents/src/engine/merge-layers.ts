// Layers merged as shown (docs/specs/035-pdf-documents/document-tools.md "Flattening"): the layers one person sees set
// as the file's own view, then every layer off taken away with its content and the rest made the pages' own, as
// Remove hidden information's "Hidden PDF layers" row does (remove-hidden.ts). A file with no layers is as it was.
import { HiddenInformation } from '../hidden-information';
import { removeHidden } from './remove-hidden';
import type { Pdfium } from './reader-file';
import { openWriter, setLayers } from './writer';

/**
 * `bytes` with its layers merged as shown: `hidden` the layers hidden for the person (null: as the file sets them);
 * `bytes` itself where the file has no layers; null where it cannot be read or written.
 */
export async function mergeLayersAsShown(
  pdfium: Pdfium,
  bytes: Uint8Array,
  hidden: readonly string[] | null,
  password: string | null,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const pdf = await openWriter(bytes, password);
  if (!pdf) return null;
  if (pdf.getLayers().length === 0) return new Uint8Array(bytes);
  let source: Uint8Array = bytes;
  if (hidden && setLayers(pdf, new Set(hidden))) {
    try {
      source = await pdf.save();
    } catch {
      return null;
    }
  }
  const removal = {
    kinds: new Set(['hiddenLayers'] as const),
    marks: 'remove',
    keepTitle: true,
  } as const;
  const removed = await removeHidden(pdfium, source, removal, password);
  return HiddenInformation.file(removed)?.bytes ?? null;
}
