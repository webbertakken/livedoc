// `pdf preview` (docs/specs/035-pdf-documents/agents.md "Verbs, tools and commands"): one page of a PDF document as a
// PNG, drawn by the api from the file as a download holds it (past its cap, here), written to --to or <name>-page-<n>.png
// here.
import { pdfTabOf, readPdfPreview, VerbRefusal, type VerbContext } from '@livedoc/agent-verbs';
import type { CliIo } from '../io';
import { pdfPageHere } from './pdf-read-here';

export type PdfPreviewInput = {
  doc: string;
  page?: number;
  tab?: string;
  width?: number;
  to?: string;
};

/** A file of the document's name, without what a file name cannot hold: a page's picture, or the PDF (page null). */
export const fileNameOf = (name: string, page: number | null) => {
  const base = name.replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '') || 'pdf';
  return page === null ? `${base}.pdf` : `${base}-page-${page}.png`;
};

export async function pdfPreview(
  io: CliIo,
  ctx: VerbContext,
  input: PdfPreviewInput,
): Promise<{ lines: string[] }> {
  const { document, tab } = await pdfTabOf(ctx, input.doc, input.tab);
  const page = input.page ?? 1;
  const asked = await readPdfPreview(ctx.api, document.id, tab.id, {
    page,
    ...(input.width === undefined ? {} : { width: input.width }),
  });
  // Past the server's cap, drawn here (agents.md "What a view reads").
  const drawn =
    !asked.ok && asked.code === 'pdf_too_large_for_server'
      ? {
          ok: true as const,
          ...(await pdfPageHere(
            ctx,
            { documentId: document.id, tabId: tab.id },
            page,
            input.width,
          )),
        }
      : asked;
  if (!drawn.ok)
    throw new VerbRefusal({
      status: drawn.status,
      code: drawn.code,
      message: drawn.message,
      hint: 'livedoc pdf view <doc> shows how many pages it has',
    });
  const target = input.to ?? fileNameOf(document.name, page);
  await io.files.writeBytes(target, drawn.png);
  ctx.log(`pdf preview ${document.id} page ${page} ${drawn.png.byteLength} bytes to ${target}`);
  return {
    lines: [
      `${target}  ${Math.max(1, Math.round(drawn.png.byteLength / 1024))} KB  page ${page} of ${drawn.pages}`,
    ],
  };
}
