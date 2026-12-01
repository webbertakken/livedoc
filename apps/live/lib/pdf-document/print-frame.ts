// Handing a print to the browser (docs/specs/035-pdf-documents/files-print-and-sync.md "Printing"): the file in a frame
// of its own, out of sight, printed once it has loaded, so the browser's own print path draws it with its own dialog.
// Pictures go in a print-only document of their own, written with the DOM, each page one picture on a sheet of its
// own size, a comments summary as text after them. The frame and what it was handed go once the print dialog closes,
// or after PDF_PRINT_FRAME_MS where the browser never says.
import { PDF_PRINT_FRAME_MS } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { PdfPrintPicture } from './pdf-print';

/** What is printed: a PDF's bytes, or pages as pictures. */
export type PdfPrintContent =
  | { readonly way: 'pdf'; readonly bytes: Uint8Array<ArrayBuffer> }
  | {
      readonly way: 'pictures';
      readonly pictures: readonly PdfPrintPicture[];
      /** The comments summary as text, after the pictures on the browser's own paper. */
      readonly summary?: string;
    };

// Out of sight, yet laid out: a frame not drawn never loads a PDF in some browsers.
const HIDDEN =
  'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';

/** The summary's text: as written, wrapped, in the browser's own sans-serif on its own paper. */
const SUMMARY_STYLE =
  '.summary{white-space:pre-wrap;overflow-wrap:anywhere;font:11pt/1.35 sans-serif;color:#202124}';

/** The print-only document's style: each picture a sheet of its page's size, nothing else on it. */
export function picturesStyle(sizes: readonly { width: number; height: number }[]): string {
  const pages = sizes
    .map(
      ({ width, height }, at) =>
        `@page p${at}{size:${width}pt ${height}pt;margin:0}.p${at}{page:p${at};width:${width}pt;height:${height}pt}`,
    )
    .join('');
  return `@page{margin:56pt}html,body{margin:0}img{display:block;break-after:page}${SUMMARY_STYLE}${pages}`;
}

// The pictures written into the frame's own empty document with the DOM, no markup parsed (trusted-types.md); ready
// once every picture is decoded.
async function writePictures(
  frame: HTMLIFrameElement,
  urls: readonly string[],
  sizes: readonly PdfPrintPicture[],
  summary: string | undefined,
) {
  const sheet = frame.contentDocument!;
  const style = sheet.createElement('style');
  style.textContent = picturesStyle(sizes);
  sheet.head.append(style);
  const images = urls.map((url, at) => {
    const image = sheet.createElement('img');
    image.className = `p${at}`;
    image.alt = '';
    image.src = url;
    return image;
  });
  sheet.body.append(...images);
  if (summary) {
    const text = sheet.createElement('div');
    text.className = 'summary';
    text.textContent = summary;
    sheet.body.append(text);
  }
  await Promise.all(images.map((image) => image.decode().catch(() => undefined)));
}

/**
 * How a print went: the print dialog opened (or closed again), the browser refused it, or it said nothing either way
 * (most browsers say nothing of a PDF printed from a frame).
 */
export type PrintOutcome = 'printed' | 'blocked' | 'unconfirmed';

/**
 * How long a page inside another page's frame waits for the print dialog to open before it counts the print as blocked:
 * a frame without `allow-modals` drops `print()` without a word (default).
 */
export const PRINT_OPENED_MS = 3_000;

/** The page is itself inside another's frame (an embed), where printing can be refused without a word. */
const framedPage = (): boolean => {
  try {
    return window.top !== window.self;
  } catch {
    return true;
  }
};

/** Prints `content` from a frame added to `host`; resolves once the frame is gone, with how the print went. */
export function printInFrame(
  content: PdfPrintContent,
  host: HTMLElement = document.body,
  framed: boolean = framedPage(),
): Promise<PrintOutcome> {
  const urls =
    content.way === 'pdf'
      ? [URL.createObjectURL(new Blob([content.bytes], { type: 'application/pdf' }))]
      : content.pictures.map(({ jpeg }) =>
          URL.createObjectURL(new Blob([jpeg], { type: 'image/jpeg' })),
        );
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = HIDDEN;
  frame.dataset.pdfPrintFrame = content.way;
  return new Promise((done) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let watch: ReturnType<typeof setTimeout> | undefined;
    let opened = false;
    const gone = (outcome: PrintOutcome) => {
      clearTimeout(timer);
      clearTimeout(watch);
      frame.remove();
      for (const url of urls) URL.revokeObjectURL(url);
      done(outcome);
    };
    const print = () => {
      const view = frame.contentWindow;
      if (!view) {
        debugLog('[pdf] print-failed step=frame', 'no window');
        gone('blocked');
        return;
      }
      view.addEventListener('beforeprint', () => (opened = true), { once: true });
      view.addEventListener('afterprint', () => gone('printed'), { once: true });
      timer = setTimeout(() => gone(opened ? 'printed' : 'unconfirmed'), PDF_PRINT_FRAME_MS);
      if (framed)
        watch = setTimeout(() => {
          if (opened) return;
          debugLog('[pdf] print-failed step=frame', 'never opened in a framed page');
          gone('blocked');
        }, PRINT_OPENED_MS);
      try {
        view.focus();
        view.print();
      } catch (error) {
        debugLog('[pdf] print-failed step=frame', String(error));
        gone('blocked');
      }
    };
    if (content.way === 'pdf') {
      frame.addEventListener('load', print, { once: true });
      frame.src = urls[0]!;
      host.append(frame);
      return;
    }
    host.append(frame);
    void writePictures(frame, urls, content.pictures, content.summary).then(print);
  });
}
