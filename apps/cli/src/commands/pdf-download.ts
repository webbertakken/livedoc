// `pdf download` (docs/specs/035-pdf-documents/agents.md "Verbs, tools and commands"): the PDF as a download holds it,
// baked on this machine as a repository sync bakes it (link/native/pdf-bake.ts), or the stored file with --stored;
// written to --to or <name>.pdf here. A bake this machine cannot make writes the stored file, saying what it lacks.
import { pdfTabOf, type VerbContext } from '@livedoc/agent-verbs';
import { ApiError } from '@livedoc/api-client';
import type { CliIo } from '../io';
import { readPdfBake, readPdfState } from '../link/native/pdf-bake';
import { fileNameOf } from './pdf-preview';

export type PdfDownloadInput = { doc: string; tab?: string; stored?: boolean; to?: string };

const kb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`;

export async function pdfDownload(
  io: CliIo,
  ctx: VerbContext,
  input: PdfDownloadInput,
): Promise<{ lines: string[] }> {
  const { document, tab } = await pdfTabOf(ctx, input.doc, input.tab);
  const ref = { documentId: document.id, tabId: tab.id };
  const target = input.to ?? fileNameOf(document.name, null);
  if (input.stored) {
    const { stored } = await readPdfState(ctx, ref);
    const res = await ctx.api.fetch(
      `/documents/${encodeURIComponent(document.id)}/files/${stored}`,
    );
    if (!res.ok) throw new ApiError(res.status, await res.text());
    const bytes = new Uint8Array(await res.arrayBuffer());
    await io.files.writeBytes(target, bytes);
    ctx.log(`pdf download ${document.id} stored ${bytes.length} bytes to ${target}`);
    return { lines: [`${target}  ${kb(bytes.length)}  the stored file`] };
  }
  const read = await readPdfBake(ctx, ref);
  await io.files.writeBytes(target, read.bytes);
  ctx.log(`pdf download ${document.id} ${read.kind} ${read.bytes.length} bytes to ${target}`);
  return {
    lines: [
      `${target}  ${kb(read.bytes.length)}`,
      ...(read.kind === 'unbaked'
        ? [
            `  the stored file: ${read.lacks} ${read.lacks === 1 ? 'change' : 'changes'} in LiveDoc not in it`,
          ]
        : []),
    ],
  };
}
