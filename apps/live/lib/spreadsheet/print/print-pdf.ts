// A spreadsheet's print as a PDF (docs/specs/029-sheets/files-and-print.md "Print", "Download", D594): every page of
// the print drawn and handed to LiveDoc's one PDF writer, loaded only now; and the browser's measure the pages' text
// is placed by, on a canvas in the cell's own font. Its charts and images are drawn as pictures first (D701), each
// among its page's items over the cells.
import type { LaidOutItem } from '@livedoc/pdf-documents/laid-out';
import { apiFetchImageBytes } from '@/lib/api/images';
import { debugLog } from '@/lib/debug-log';
import { printFaceSource } from '@/lib/text-document/print/print-faces';
import { facesOf, type PrintDocument } from './print-document';
import { decodeInBrowser, objectPictures, type ObjectDrawing } from './print-object-pictures';
import type { PrintMeasure } from './print-page-items';

/** The PDF, or that it could not be made (logged). */
export type SheetsPdf =
  { readonly ok: true; readonly bytes: Uint8Array<ArrayBuffer> } | { readonly ok: false };

/** Where a print's gallery images are read from: the spreadsheet's owner, document and share link. */
export type PrintImageAccess = {
  readonly ownerId: string;
  readonly documentId: string;
  readonly shareCode: string | null;
};

// An Offline Mode image is its own bytes, a base64 raster data URL; any other data URL is no picture.
const INLINE_PICTURE = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/;

/** The browser's drawing of a print's pictures, its gallery images read with the spreadsheet's access. */
export function browserObjectDrawing(access: PrintImageAccess): ObjectDrawing {
  return {
    image: async (imageId) => {
      if (imageId.startsWith('data:')) {
        if (!INLINE_PICTURE.test(imageId)) return undefined;
        return new Uint8Array(await (await fetch(imageId)).arrayBuffer());
      }
      return apiFetchImageBytes(access.ownerId, imageId, {
        documentId: access.documentId,
        shareCode: access.shareCode,
      });
    },
    decode: decodeInBrowser,
    canvas: (width, height) => new OffscreenCanvas(width, height),
  };
}

export async function writeSheetsPdf(
  document: Extract<PrintDocument, { ok: true }>,
  title: string,
  drawing: ObjectDrawing,
  /** The file's Subject: a PDF copy kept in LiveDoc names its spreadsheet there. */
  subject?: string,
): Promise<SheetsPdf> {
  const started = performance.now();
  try {
    const drawn = Array.from({ length: document.count }, (_, index) => document.page(index));
    const { pictures, leftOut } = await objectPictures(
      drawn.flatMap((page) => page.objects),
      drawing,
    );
    let next = 0;
    const pages = drawn.map((page) => {
      const own = pictures.slice(next, (next += page.objects.length));
      const items: LaidOutItem[] = [...page.page.items];
      items.splice(page.objectsAt, 0, ...own.filter((picture) => picture !== null));
      return { ...page, page: { ...page.page, items } };
    });
    const { writeLaidOutPages, fetchMarkFace } = await import('@livedoc/pdf-documents/laid-out');
    const written = await writeLaidOutPages(
      {
        title,
        ...(subject ? { subject } : {}),
        created: new Date(),
        faces: facesOf(pages),
        pages: pages.map((drawn) => drawn.page),
        outline: [],
        tags: [],
      },
      printFaceSource((url) => fetch(url), fetchMarkFace),
    );
    if (!written.ok) {
      debugLog('[sheets-print] pdf failed', { refusal: written.refusal });
      return { ok: false };
    }
    debugLog('[sheets-print] pdf written', {
      pages: pages.length,
      bytes: written.bytes.byteLength,
      missing: written.missing,
      pictures: pictures.length,
      picturesLeftOut: leftOut,
      facesFailed: written.facesFailed,
      ms: Math.round(performance.now() - started),
    });
    return { ok: true, bytes: written.bytes };
  } catch (error) {
    debugLog('[sheets-print] pdf failed', { error: String(error) });
    return { ok: false };
  }
}

/** The browser's measure: a canvas's, in the font's CSS stack. */
export function canvasMeasure(): PrintMeasure {
  let context: CanvasRenderingContext2D | null | undefined;
  return (text, font) => {
    context ??= document.createElement('canvas').getContext('2d');
    if (!context) return [...text].length * font.px * 0.5;
    context.font = `${font.italic ? 'italic ' : ''}${font.bold ? '700 ' : ''}${font.px}px ${font.stack}`;
    return context.measureText(text).width;
  };
}
