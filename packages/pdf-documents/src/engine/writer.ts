// The stored file as the writer reads it (docs/specs/035-pdf-documents/saving.md "Addition or rewrite"). With
// bake.ts, the only files that drive the writer. What is answered here is read only: a bake opens its own copy.
import { PDF, PdfArray, PdfName } from '@libpdf/core';
import type { PdfLayer } from '../engine-contract';
import { PDF_MAX_LAYERS, PDF_NAME_MAX_CHARS } from '../limits';
import type { Unprotect } from './signature-coverage';

/**
 * A copy of the stored file opened by the writer, with the password the file was opened with; null where the writer
 * cannot read it, or cannot use its password. The stored bytes are never touched.
 */
export async function openWriter(stored: Uint8Array, password: string | null): Promise<PDF | null> {
  try {
    const pdf = await PDF.load(
      stored.slice(),
      password === null ? undefined : { credentials: password },
    );
    // The writer opens a protected file whatever password it is given, and says afterwards whether that password
    // was the file's: one it could not use reads nothing, so there is no writer for the file.
    return pdf.isAuthenticated ? pdf : null;
  } catch {
    return null;
  }
}

/**
 * How a string of the file is read out of its protection: as it is where the file has none; none can be read where
 * the writer could not open the file, or not with its password.
 */
export function unprotecting(pdf: PDF | null): Unprotect | null {
  if (pdf && !pdf.context.info.isEncrypted) return null;
  const handler = pdf?.context.info.securityHandler;
  return (bytes, number, generation) => {
    try {
      return handler?.decryptString(bytes, number, generation) ?? null;
    } catch {
      return null;
    }
  };
}

/**
 * The file's PDF layers in the file's order, at most `most`, and whether it holds more; none where the writer could
 * not read the file.
 */
export function layersOf(
  pdf: PDF | null,
  most = PDF_MAX_LAYERS,
): { readonly layers: readonly PdfLayer[]; readonly cut: boolean } {
  const held = pdf?.getLayers() ?? [];
  return {
    layers: held.slice(0, most).map((layer) => ({
      id: layerId(layer),
      name: layer.name.slice(0, PDF_NAME_MAX_CHARS),
      visible: layer.visible,
      locked: layer.locked,
    })),
    cut: held.length > most,
  };
}

/** A layer's id as the engine names it: its object number. */
const layerId = (layer: { ref: { objectNumber: number } }): string => `o:${layer.ref.objectNumber}`;

/**
 * Sets the layers of the writer's copy as one person asks (reading-surface.md "Layers"): the ones `hidden` off and
 * every other on, for the reader to draw from; false where the file has no layers to set. The stored file is never
 * touched: the writer reads its own copy.
 */
export function setLayers(pdf: PDF, hidden: ReadonlySet<string>): boolean {
  const resolve = (ref: Parameters<PDF['getObject']>[0]) => pdf.getObject(ref);
  const settings = pdf.getCatalog().getDict('OCProperties', resolve)?.getDict('D', resolve);
  const layers = pdf.getLayers();
  if (!settings || layers.length === 0) return false;
  settings.set('BaseState', PdfName.of('ON'));
  settings.set('ON', new PdfArray(layers.filter((l) => !hidden.has(layerId(l))).map((l) => l.ref)));
  settings.set('OFF', new PdfArray(layers.filter((l) => hidden.has(layerId(l))).map((l) => l.ref)));
  // A state set by how the file is used (viewing, printing) would set it again over the person's.
  settings.delete('AS');
  return true;
}

/**
 * `pdf` written whole: a header, every object the file leads to, and where they are, and nothing else. The writer
 * hands back the bytes it was given where nothing changed, with all that was left behind in them, so it is always told
 * that something did.
 */
export async function savedWhole(pdf: PDF): Promise<Uint8Array<ArrayBuffer>> {
  pdf.getCatalog().set('Type', PdfName.of('Catalog'));
  return (await pdf.save()) as Uint8Array<ArrayBuffer>;
}
