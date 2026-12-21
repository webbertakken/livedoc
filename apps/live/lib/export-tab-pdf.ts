// PDF export (docs/specs/013-workspace/folders.md export menu): the rendered canvas as a PDF of one page, one
// picture. The pixels are packed without loss and the file is written by the repository's
// one PDF writer (docs/specs/035-pdf-documents/files-print-and-sync.md "One writer"), which loads when a PDF is
// asked for and never with the editor: nothing of it is imported here but its types.
import type { Tab } from '@livedoc/document';
import type { PicturePage, PicturePagesRefusal } from '@livedoc/pdf-documents/pictures';
import { renderedExportScale, renderTabToCanvas, type ImageExportOpts } from './export-tab';

const loadWriter = () => import('@livedoc/pdf-documents/pictures');

/** The tab as a one-page PDF; `subject` is the file's Subject (a copy kept in LiveDoc names its document there). */
export async function exportTabAsPdf(
  tab: Tab,
  opts: ImageExportOpts = {},
  subject = '',
): Promise<Blob> {
  const canvas = await renderTabToCanvas(tab, opts);
  const { PDF_MAX_PAGE_POINTS, rgbOverWhite } = await loadWriter();
  const { mediaW, mediaH } = singlePageMedia(
    canvas.width,
    canvas.height,
    renderedExportScale(canvas),
    PDF_MAX_PAGE_POINTS,
  );
  const picture = { width: canvas.width, height: canvas.height, rgb: rgbOverWhite(rgbaOf(canvas)) };
  return picturesAsPdf([{ ...picture, pageWidth: mediaW, pageHeight: mediaH }], tab, subject);
}

// CSS px to PDF points (96 to 72 per inch): an A4 page is 595 x 842 pt, as printed.
const PT_PER_PX = 0.75;

/** A single-page PDF's page in points: the canvas at its CSS size (pixels / render scale) at
 *  0.75 pt per px, so it prints at the size it shows rather than at the render's 2x; a page past
 *  `mostPoints`, the most a PDF page measures on a side, shrinks uniformly to fit it. The image keeps
 *  every pixel either way. */
export function singlePageMedia(
  pixelW: number,
  pixelH: number,
  scale: number,
  mostPoints: number,
): { mediaW: number; mediaH: number } {
  const w = (pixelW / scale) * PT_PER_PX;
  const h = (pixelH / scale) * PT_PER_PX;
  const fit = Math.min(1, mostPoints / Math.max(w, h, 1));
  const pt = (n: number) => Math.max(1, Math.round(n * fit * 100) / 100);
  return { mediaW: pt(w), mediaH: pt(h) };
}

// The canvas's pixels with their alpha, which the writer lays over white: a PDF's /DeviceRGB carries none, and
// see-through regions would otherwise come out black. Raw pixels rather than a JPEG, so nothing is lost.
function rgbaOf(canvas: HTMLCanvasElement): Uint8ClampedArray {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('PDF rendering failed: no 2d context');
  return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
}

// What the export dialog shows when the pages are no PDF.
const NOT_WRITTEN: Readonly<Record<PicturePagesRefusal, string>> = {
  no_pages: 'There is no page to export.',
  picture_size: 'PDF rendering failed: the picture came out empty.',
  page_size: 'A page is larger than a PDF page can be.',
  info_entry: 'PDF rendering failed: the file could not say where it came from.',
};

/** The pages as a PDF titled as their tab is named. */
async function picturesAsPdf(
  pages: readonly PicturePage[],
  tab: Tab,
  subject: string,
): Promise<Blob> {
  const { writePicturePages } = await loadWriter();
  const written = await writePicturePages(pages, { title: tab.name, subject });
  if (!written.ok) throw new Error(NOT_WRITTEN[written.refusal]);
  return new Blob([written.bytes], { type: 'application/pdf' });
}
