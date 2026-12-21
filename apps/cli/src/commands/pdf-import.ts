// `pdf import` (docs/specs/035-pdf-documents/agents.md "Importing"): a PDF on this computer made a new PDF document,
// as the Explorer's upload makes one; its size checked before its bytes are read.
import { importPdf, VerbRefusal, type VerbContext } from '@livedoc/agent-verbs';
import { FILE_TAB_MAX_BYTES } from '@livedoc/document';
import type { CliIo } from '../io';

export type PdfImportInput = { file: string; name?: string };

/** The exit each refusal maps to: what is not a PDF is the caller's; storage the host's. */
const REFUSED_STATUS: Readonly<Record<string, number>> = {
  not_a_pdf: 400,
  file_too_large: 413,
  usage_exceeded: 413,
  files_unavailable: 503,
};

const kb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`;

export async function pdfImport(
  io: CliIo,
  ctx: VerbContext,
  input: PdfImportInput,
): Promise<{ lines: string[] }> {
  const path = input.file.startsWith('/') ? input.file : `${io.cwd}/${input.file}`;
  const size = await io.files.size(path);
  if (size !== null && size > FILE_TAB_MAX_BYTES)
    throw new VerbRefusal({
      status: 413,
      code: 'file_too_large',
      message: 'This file is larger than 100 MB, the most LiveDoc holds for one file.',
      hint: 'a PDF of up to 100 MB opens',
    });
  const bytes = size === null ? null : await io.files.readBytes(path);
  if (!bytes)
    throw new VerbRefusal({
      status: 404,
      code: 'file_not_found',
      message: `No file ${input.file}.`,
      hint: 'give the path of a PDF',
    });
  const made = await importPdf(
    ctx,
    {
      bytes,
      fileName: input.file.split('/').at(-1)!,
      ...(input.name !== undefined ? { name: input.name } : {}),
    },
    'cli',
  );
  if (!made.ok)
    throw new VerbRefusal({
      status: REFUSED_STATUS[made.code] ?? 400,
      code: made.code,
      message: made.message,
      hint: made.code === 'not_a_pdf' ? 'give the path of a PDF' : 'nothing was made',
    });
  return {
    lines: [
      `+ pdf ${made.documentId.slice(0, 8)} ${JSON.stringify(made.name)} · ${kb(made.size)} · ${ctx.host}/document/${made.documentId}`,
    ],
  };
}
