// A PDF made a new PDF document by an agent (docs/specs/035-pdf-documents/agents.md "Importing"): checked to be a PDF
// by its bytes, stored as the editor stores an arriving PDF (asked first, sent whole or in parts), then named by a new
// document's one PDF tab, tagged with the client that made it. A refusal makes nothing. `livedoc pdf import` and
// `import_pdf` both run it.
import { ApiError } from '@livedoc/api-client';
import { CLIENT_HEADER } from '@livedoc/api-schema';
import { blobKeyOf, FILE_TAB_MAX_BYTES } from '@livedoc/document';
import {
  isPdfBytes,
  newPdfTab,
  PDF_MCP_IMPORT_MAX_BYTES,
  pdfNameFromFile,
  UNTITLED_PDF,
} from '@livedoc/pdf-documents';
import { bytesOfBase64 } from '@livedoc/text-documents';
import type { VerbContext } from '../define';
import { sendBlob } from '../files/send-blob';

export type ImportPdfInput = {
  bytes: Uint8Array<ArrayBuffer>;
  /** The file's name, which names the document; none: `Untitled PDF`. */
  fileName?: string;
  /** The document's name, over the file's. */
  name?: string;
};

export type ImportedPdf =
  | { ok: true; documentId: string; tabId: string; name: string; size: number }
  | { ok: false; code: string; message: string };

/** What each refusal of an import says (agents.md "Importing"; the editor's own words where it has them). */
export const PDF_IMPORT_REFUSAL_WORDS: Readonly<Record<string, string>> = {
  not_a_pdf: 'Those bytes are not a PDF.',
  file_too_large: 'This file is larger than 100 MB, the most LiveDoc holds for one file.',
  files_unavailable: 'This server has no file storage.',
  usage_exceeded: "This file doesn't fit in the file storage that is left.",
};

const refusal = (
  ctx: Pick<VerbContext, 'log'>,
  code: string,
): Extract<ImportedPdf, { ok: false }> => {
  ctx.log(`[pdf] import-refused name=${code}`);
  return {
    ok: false,
    code,
    message: PDF_IMPORT_REFUSAL_WORDS[code] ?? `The api refused the PDF (${code}).`,
  };
};

/** Whether the api's error is a refusal of this import by name: a server failure and a refused credential are not. */
const refusedByName = (error: unknown): error is ApiError =>
  error instanceof ApiError &&
  error.status !== 401 &&
  (error.status < 500 || (error.code !== null && error.code in PDF_IMPORT_REFUSAL_WORDS));

/** Makes a PDF document of `bytes`, or names why not; a server failure and a refused credential throw. */
export async function importPdf(
  ctx: Pick<VerbContext, 'api' | 'log' | 'newId'>,
  input: ImportPdfInput,
  client: 'mcp' | 'cli',
): Promise<ImportedPdf> {
  const { bytes } = input;
  if (bytes.byteLength > FILE_TAB_MAX_BYTES) return refusal(ctx, 'file_too_large');
  if (!isPdfBytes(bytes)) return refusal(ctx, 'not_a_pdf');
  const name =
    input.name?.trim() ||
    (input.fileName === undefined ? UNTITLED_PDF : pdfNameFromFile(input.fileName));
  const documentId = ctx.newId();
  const tabId = ctx.newId();
  try {
    const key = await blobKeyOf(bytes);
    const { held } = await sendBlob(ctx, key, bytes, null);
    const tab = newPdfTab(tabId, name, key, bytes.byteLength);
    await ctx.api.json('/documents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [CLIENT_HEADER]: client },
      // No intent: the api files it as it files the editor's arriving PDF.
      body: JSON.stringify({ id: documentId, name, tabs: [tab], source: client }),
    });
    ctx.log(`[pdf] import bytes=${bytes.byteLength} held=${held ? 'yes' : 'no'} door=${client}`);
    return { ok: true, documentId, tabId, name, size: bytes.byteLength };
  } catch (error) {
    if (!refusedByName(error)) throw error;
    return refusal(ctx, error.code ?? `http_${error.status}`);
  }
}

export type SentPdf =
  { ok: true; bytes: Uint8Array<ArrayBuffer> } | { ok: false; code: string; message: string };

/**
 * The bytes an MCP import sends as base64, held to PDF_MCP_IMPORT_MAX_BYTES before a byte is decoded; or why not:
 * `file_too_large` naming the CLI, `invalid_value` for text that is not base64.
 */
export function pdfBytesOfBase64(data: string): SentPdf {
  const text = data.replace(/\s+/g, '');
  const padding = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0;
  if (Math.floor((text.length * 3) / 4) - padding > PDF_MCP_IMPORT_MAX_BYTES)
    return {
      ok: false,
      code: 'file_too_large',
      message: `A PDF sent here is at most ${PDF_MCP_IMPORT_MAX_BYTES / 1024 / 1024} MiB; open a larger one with livedoc pdf import <file>.`,
    };
  const bytes = bytesOfBase64(text);
  if (bytes === null)
    return { ok: false, code: 'invalid_value', message: 'data is the PDF as base64.' };
  return { ok: true, bytes };
}
