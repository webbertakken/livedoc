// The PDF document verbs (docs/specs/035-pdf-documents/agents.md "Verbs, tools and commands"): read a PDF document
// through its views. The kind is its own resource, `pdf`, as a text document is.
import { z } from 'zod';
import { defineVerb, VerbRefusal, type Verb, type VerbContext } from '../define';
import { PDF_VIEWS, pdfTabIn, readPdfView } from '../pdf-documents/pdf-document-calls';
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

export const pdfVerbs: readonly Verb[] = [pdfView];
