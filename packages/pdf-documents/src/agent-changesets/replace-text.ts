// A changeset's replace-text (docs/specs/035-pdf-documents/agents.md "How a changeset is written"; editing-text.md
// "Find and replace"): the one occurrence of the old words in the pages' own text boxes, found as Find and replace
// finds them, swapped for the new as a person's Replace swaps them, the box's edit put whole under its first fragment.
// The boxes' words are kept as the operation leaves them, so a later operation finds what this one wrote.
import { BoxReplace } from '../box-replace';
import { PDF_TEXT_BOX_MAX_CHARS } from '../limits';
import type { PageName } from '../page-name';
import { PdfChange } from '../pdf-change';
import { TextBoxEntry } from '../text-box-entry';
import { write, type EditingContext } from './editing';
import { refused, type Outcome } from './outcome';
import type { PdfOp } from './pdf-ops';
import type { PdfChangesetBox } from './text-boxes-read';

/** What replace-text reads: the pages in the live order, and their boxes as they stand, updated as it writes. */
export type ReplaceTextContext = EditingContext & {
  readonly boxes: Map<PageName, PdfChangesetBox[]> | null;
};

type ReplaceTextOp = Extract<PdfOp, { op: 'replace-text' }>;

const flat = (words: string): string => words.replace(/\s+/g, ' ').trim();

export function replaceText(ctx: ReplaceTextContext, op: ReplaceTextOp): Outcome {
  const { target, to } = op;
  if (!ctx.boxes) return refused('invalid_operation', 'the PDF’s text boxes were not read');
  if (target.page !== null && target.page > ctx.pages.length)
    return refused(
      'page_not_found',
      `the PDF has ${ctx.pages.length} ${ctx.pages.length === 1 ? 'page' : 'pages'}; page ${target.page} is none of them`,
    );
  const hits: { number: number; name: PageName; box: number; span: readonly [number, number] }[] =
    [];
  for (const [index, { name }] of ctx.pages.entries()) {
    if (target.page !== null && target.page !== index + 1) continue;
    for (const [at, box] of (ctx.boxes.get(name) ?? []).entries())
      for (const span of BoxReplace.spans(box.words, target.text))
        hits.push({ number: index + 1, name, box: at, span });
  }
  const where = target.page === null ? '' : ` on page ${target.page}`;
  if (hits.length === 0)
    return refused('text_not_found', `"${target.text}" is in no text box${where} of the PDF`);
  if (hits.length > 1)
    return refused(
      'text_ambiguous',
      `"${target.text}" is in the PDF ${hits.length} times${where}; quote more of it, or name its page with --page`,
      hits.map((hit) => ({
        page: hit.number,
        line: flat(
          ctx
            .boxes!.get(hit.name)!
            [hit.box]!.words.map((run) => run.text)
            .join(''),
        ),
      })),
    );
  const [hit] = hits as [(typeof hits)[number]];
  const boxes = ctx.boxes.get(hit.name)!;
  const box = boxes[hit.box]!;
  if (!box.readable)
    return refused(
      'text_not_editable',
      `"${target.text}" on page ${hit.number} is in a font that maps no characters; it cannot be typed in`,
    );
  const words = BoxReplace.put(box.words, [hit.span], to);
  if (BoxReplace.length(words) > PDF_TEXT_BOX_MAX_CHARS)
    return refused(
      'text_too_long',
      `the box on page ${hit.number} would hold more than ${PDF_TEXT_BOX_MAX_CHARS} characters`,
    );
  const change = PdfChange.editTextBox(hit.name, TextBoxEntry.of(box.lines, words, box.format));
  const outcome = write(ctx, [change], `replaced page ${hit.number} "${target.text}"`);
  if ('line' in outcome) boxes[hit.box] = { ...box, words };
  return outcome;
}
