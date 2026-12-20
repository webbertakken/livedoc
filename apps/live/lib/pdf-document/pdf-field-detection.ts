// Detect fields' proposals (docs/specs/035-pdf-documents/building-fields.md "Detecting fields"): each blank a page has,
// named by its label or by its type as a field made with the tools is, a name taken given the next number ("Name 2");
// at most PDF_DETECT_PROPOSALS_MAX of them, in page order. A name typed for one meets what a built field's name meets.
// Pure.
import {
  BuiltFields,
  PDF_DETECT_PROPOSALS_MAX,
  type Box,
  type BuiltField,
  type DetectedBlank,
  type PageName,
} from '@livedoc/pdf-documents';
import { NAME_MALFORMED_COPY, takenCopy, type PdfNamedField } from './pdf-field-naming';

/** A field proposed: its page by index, what it would be made as, and whether it is ticked to be made. */
export type PdfFieldProposal = {
  readonly key: string;
  readonly page: number;
  readonly type: DetectedBlank['type'];
  readonly rect: Box;
  readonly name: string;
  readonly comb: number | null;
  readonly ticked: boolean;
};

/** The name `name` with the next number free among `taken`: itself where free, else "Name 2", "Name 3", .... */
function freeName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  for (let n = 2; ; n += 1) if (!taken.has(`${name} ${n}`)) return `${name} ${n}`;
}

/** The proposals for every page's blanks, in page order, named; and whether more were found than are listed. */
export function proposalsOf(
  pages: readonly (readonly DetectedBlank[])[],
  named: readonly PdfNamedField[],
): { proposals: PdfFieldProposal[]; cut: boolean } {
  const taken = new Set(named.map(({ name }) => name));
  const all = pages.flatMap((blanks, page) => blanks.map((blank) => ({ blank, page })));
  const proposals = all.slice(0, PDF_DETECT_PROPOSALS_MAX).map(({ blank, page }, at) => {
    const name = blank.label
      ? freeName(blank.label, taken)
      : BuiltFields.nameFor(blank.type, taken);
    taken.add(name);
    return {
      key: `d${at}`,
      page,
      type: blank.type,
      rect: blank.rect,
      name,
      comb: blank.comb,
      ticked: true,
    };
  });
  return { proposals, cut: all.length > proposals.length };
}

/** Why a proposal's name cannot be made, or null: malformed, or another type's, there or among those ticked. */
export function proposalProblem(
  proposal: PdfFieldProposal,
  proposals: readonly PdfFieldProposal[],
  named: readonly PdfNamedField[],
): string | null {
  if (!BuiltFields.isName(proposal.name)) return NAME_MALFORMED_COPY;
  const others: PdfNamedField[] = [
    ...named,
    ...proposals.filter((other) => other.ticked && other.key !== proposal.key),
  ];
  const other = others.find(({ name, type }) => name === proposal.name && type !== proposal.type);
  return other ? takenCopy(proposal.name, other.type) : null;
}

/** The field a proposal makes on its page: as the tools make one, a comb with its boxes as its limit. */
export function fieldOf(proposal: PdfFieldProposal, page: PageName, added: number): BuiltField {
  const made = BuiltFields.made(proposal.type, proposal.name, page, proposal.rect, added);
  return proposal.comb && made.type === 'text'
    ? { ...made, comb: true, limit: proposal.comb }
    : made;
}
