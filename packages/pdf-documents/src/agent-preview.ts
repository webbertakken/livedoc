// A page's picture for an agent (docs/specs/035-pdf-documents/agents.md "Reading"): the engine's own drawing of one
// page of the file as Download writes it, at a width asked, its longer side at most PDF_PREVIEW_MAX_PX, on paper
// always: marks in, Dark pages never.
import type { PdfEngine } from './engine-contract';
import { pagePng } from './engine/page-png';
import { PDF_PREVIEW_MAX_PX, PDF_PREVIEW_WIDTH_PX } from './limits';

export type PdfPagePreview =
  | {
      readonly ok: true;
      readonly png: Uint8Array<ArrayBuffer>;
      readonly width: number;
      readonly height: number;
      /** How many pages the file has. */
      readonly pages: number;
    }
  | {
      readonly ok: false;
      readonly refusal: 'pdf_protected' | 'pdf_unreadable' | 'page_not_found';
      readonly pages?: number;
    };

/** Page `number` (from 1) of `file` drawn `width` pixels wide, its longer side held to the most. */
export async function previewPdfPage(
  engine: PdfEngine,
  file: Uint8Array<ArrayBuffer>,
  number: number,
  width: number = PDF_PREVIEW_WIDTH_PX,
): Promise<PdfPagePreview> {
  const opened = await engine.open(file.slice());
  if (!opened.ok)
    return { ok: false, refusal: opened.needsPassword ? 'pdf_protected' : 'pdf_unreadable' };
  const page = opened.pages[number - 1];
  if (!page) return { ok: false, refusal: 'page_not_found', pages: opened.pages.length };
  const longer = Math.max(page.width, page.height);
  const scale = Math.min(width / page.width, PDF_PREVIEW_MAX_PX / longer);
  const drawn = await engine.drawPage(number - 1, scale, 0, undefined, 'paper');
  if (!drawn) return { ok: false, refusal: 'pdf_unreadable' };
  return {
    ok: true,
    png: await pagePng(drawn),
    width: drawn.width,
    height: drawn.height,
    pages: opened.pages.length,
  };
}
