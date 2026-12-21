// The PDF document verbs (docs/specs/035-pdf-documents/agents.md "Verbs, tools and commands"): read a PDF document
// through its views. The kind is its own resource, `pdf`, as a text document is.
import { z } from 'zod';
import { defineVerb, VerbRefusal, type Verb, type VerbContext } from '../define';
import { editPdf, PDF_VIEWS, pdfTabIn, readPdfView } from '../pdf-documents/pdf-document-calls';
import { documentOf } from './shared';

const docArg = z.string().describe('A name, id prefix or LiveDoc URL');
const tabFlag = z
  .string()
  .optional()
  .describe('The PDF tab, by name or id, when the document holds several');

/** The document a command names and its PDF tab: the one `tab` names, else its first. */
export async function pdfTabOf(ctx: VerbContext, doc: string, tab: string | undefined) {
  const document = await documentOf(ctx, doc);
  const found = pdfTabIn({ name: document.name, tabs: document.tabs }, tab);
  if (!found.ok)
    throw new VerbRefusal({
      status: 404,
      code: 'not_a_pdf_document',
      message: found.message,
      lines: found.tabs.map((t) => `tab ${JSON.stringify(t.name)} ${t.id.slice(0, 8)}`),
      hint: 'name its PDF tab with --tab, or list the tabs: livedoc tab ls <doc>',
    });
  return { document, tab: found.tab };
}

export const pdfView = defineVerb({
  id: 'pdf.view',
  summary: 'Read a PDF document',
  description:
    'Prints a PDF document as one of its views, read from the file as a download holds it: overview (the default), ' +
    'outline (bookmarks), text (by page; --pages 3-7), fields, marks, comments, signatures, or find (--q).',
  behaviour: 'read',
  input: z.object({
    doc: docArg,
    view: z.enum(PDF_VIEWS).optional().describe('The view; overview by default'),
    tab: tabFlag,
    pages: z.string().optional().describe('text and find: a page or a range, like 3 or 3-7'),
    q: z.string().optional().describe('find: what to look for, case and accents ignored'),
    budget: z.coerce.number().int().positive().optional().describe('Tokens to fit the view in'),
  }),
  output: z.object({ text: z.string() }),
  run: async (ctx, input) => {
    const { document, tab } = await pdfTabOf(ctx, input.doc, input.tab);
    const read = await readPdfView(ctx.api, document.id, tab.id, {
      view: input.view ?? 'overview',
      door: 'cli',
      ...(input.pages !== undefined ? { pages: input.pages } : {}),
      ...(input.q !== undefined ? { q: input.q } : {}),
      ...(input.budget !== undefined ? { budget: input.budget } : {}),
    });
    if (!read.ok)
      throw new VerbRefusal({
        status: read.status,
        code: read.code,
        message: read.message,
        hint:
          read.code === 'invalid_value'
            ? 'livedoc pdf view <doc> text --pages 3-7, or find --q "words"'
            : 'livedoc pdf view <doc> overview',
      });
    return { text: read.text };
  },
  text: ({ text }) => [text],
  cli: {
    positionals: ['doc', 'view'],
    examples: ['livedoc pdf view Contract', 'livedoc pdf view 3f9c text --pages 2-4'],
    prints: 'the view',
  },
});

// `pdf preview`: the CLI writes the picture, so it runs it (apps/cli/src/commands/pdf-preview.ts).
export const pdfPreview = defineVerb({
  id: 'pdf.preview',
  summary: 'A page of a PDF document as a picture',
  description:
    'Writes one page as a PNG, drawn from the file as a download holds it, on paper with every mark, --width pixels ' +
    'wide (1000 by default, the longer side at most 2000), to --to or <name>-page-<n>.png here.',
  behaviour: 'read',
  local: true,
  input: z.object({
    doc: docArg,
    page: z.coerce.number().int().positive().optional().describe('The page, from 1; 1 by default'),
    tab: tabFlag,
    width: z.coerce.number().int().positive().optional().describe('Pixels wide'),
    to: z.string().optional().describe('The file to write'),
  }),
  output: z.object({ lines: z.array(z.string()) }),
  text: ({ lines }) => lines,
  cli: {
    positionals: ['doc', 'page'],
    examples: [
      'livedoc pdf preview Contract 2',
      'livedoc pdf preview 3f9c 1 --width 600 --to cover.png',
    ],
    prints: '<path>  <n> KB  page <n> of <pages>',
  },
});

// `pdf download`: the CLI bakes on this machine, as a repository sync does (apps/cli/src/commands/pdf-download.ts).
export const pdfDownload = defineVerb({
  id: 'pdf.download',
  summary: 'A PDF document as a file',
  description:
    'Writes the PDF as a download holds it, every change made in LiveDoc baked in on this machine, to --to or ' +
    '<name>.pdf here; --stored writes the stored file as it came. Where a change cannot be baked here (a password, ' +
    'a form that calculates), it writes the stored file and says how many changes it lacks.',
  behaviour: 'read',
  local: true,
  input: z.object({
    doc: docArg,
    tab: tabFlag,
    stored: z
      .boolean()
      .optional()
      .describe('The stored file as it came, without the changes made in LiveDoc'),
    to: z.string().optional().describe('The file to write'),
  }),
  output: z.object({ lines: z.array(z.string()) }),
  text: ({ lines }) => lines,
  cli: {
    positionals: ['doc'],
    examples: [
      'livedoc pdf download Contract',
      'livedoc pdf download 3f9c --stored --to original.pdf',
    ],
    prints: '<path>  <n> KB, and what it lacks',
  },
});

// `pdf import`: the CLI reads the file, so it runs it (apps/cli/src/commands/pdf-import.ts).
export const pdfImport = defineVerb({
  id: 'pdf.import',
  summary: 'Open a PDF file as a new PDF document',
  description:
    'Makes a new PDF document of a PDF on this computer, as dropping it in the Explorer does: the file stored as it ' +
    'is, named after the file or --name. Prints its id, size and link.',
  behaviour: 'write',
  local: true,
  input: z.object({
    file: z.string().describe('The PDF to open'),
    name: z.string().optional().describe('The PDF document’s name; the file’s by default'),
  }),
  output: z.object({ lines: z.array(z.string()) }),
  text: ({ lines }) => lines,
  cli: {
    positionals: ['file'],
    examples: ['livedoc pdf import lease.pdf', 'livedoc pdf import scan.pdf --name "Signed lease"'],
    prints: '+ pdf <ref> "<name>" · <n> KB · <link>',
  },
});

export const pdfEdit = defineVerb({
  id: 'pdf.edit',
  summary: 'Review a PDF document',
  description:
    'Applies PDF operations as one changeset, all or nothing: the words as one operation, or --file (- for stdin) one ' +
    'a line. highlight, underline or strikethrough "<text>", note, comment, resolve, reopen, fill, remove; an ' +
    'Editor also pages, bookmark and properties. Prints a ' +
    'result line each, then the changeset to revert.',
  behaviour: 'write',
  input: z.object({
    doc: docArg,
    ops: z.array(z.string()).optional().describe('One operation, as words'),
    file: z.string().optional().describe('Operations one a line, from a file or - for stdin'),
    tab: tabFlag,
    summary: z.string().optional().describe('What the change is, shown to people'),
    dryRun: z.boolean().optional().describe('Print the result lines and write nothing'),
  }),
  output: z.object({
    dryRun: z.boolean(),
    changeset: z
      .object({
        id: z.string(),
        counts: z.object({ added: z.number(), changed: z.number(), removed: z.number() }),
      })
      .nullable(),
    results: z.array(z.string()),
  }),
  run: async (ctx, input) => {
    if ((input.file === undefined) === !input.ops?.length)
      throw new VerbRefusal({
        status: 400,
        code: 'invalid_operation',
        message: 'give one operation as words, or --file with one a line',
        hint: `livedoc pdf edit <doc> highlight '"the late fee"'`,
      });
    const ops = input.file !== undefined ? await ctx.readInput(input.file) : input.ops!.join(' ');
    const { document, tab } = await pdfTabOf(ctx, input.doc, input.tab);
    const edited = await editPdf(ctx.api, document.id, tab.id, {
      ops,
      ...(input.summary !== undefined ? { summary: input.summary } : {}),
      ...(input.dryRun !== undefined ? { dryRun: input.dryRun } : {}),
    });
    if (!edited.ok)
      throw new VerbRefusal({
        status: edited.status,
        code: edited.code,
        message: `${edited.line ? `line ${edited.line}: ` : ''}${edited.message}`,
        lines: edited.occurrences.map((o) => `page ${o.page}: ${o.line}`),
        hint:
          edited.code === 'text_ambiguous' || edited.code === 'text_not_found'
            ? 'read it as it stands: livedoc pdf view <doc> find --q "<text>"'
            : edited.code === 'ref_not_found'
              ? 'the refs: livedoc pdf view <doc> marks'
              : 'the operations: livedoc guide pdf',
      });
    const { ok: _ok, ...answer } = edited;
    return answer;
  },
  text: ({ dryRun, changeset, results }) => [
    ...results,
    dryRun
      ? 'dry run, nothing written'
      : changeset
        ? `~ pdf changeset ${changeset.id} · ${changeset.counts.added} added, ${changeset.counts.changed} changed · revert: livedoc changeset revert <doc> ${changeset.id}`
        : 'nothing changed',
  ],
  quiet: ({ changeset }) => (changeset ? [changeset.id] : []),
  cli: {
    positionals: ['doc', '...ops'],
    flags: { file: { short: 'f' } },
    examples: [
      `livedoc pdf edit Contract highlight '"the late fee"' --summary "flag the fee"`,
      'livedoc pdf edit 3f9c -f review.txt --dry-run',
    ],
    prints: 'a result line each operation, then the changeset',
  },
});

export const pdfVerbs: readonly Verb[] = [pdfView, pdfEdit, pdfPreview, pdfDownload, pdfImport];
