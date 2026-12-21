// Detect fields' proposals (docs/specs/035-pdf-documents/building-fields.md "Detecting fields"): each blank a page has,
// named by its label or by its type as a field made with the tools is, a name taken given the next number ("Name 2");
// at most PDF_DETECT_PROPOSALS_MAX of them, in page order; a radio group's buttons named once, as one. A name typed for
// one meets what a built field's name meets. Pure.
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
  // What a radio button stands for, as read; '' where nothing was, and for every other type.
  readonly option: string;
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
  // A radio group's name, by its page and its group: its buttons are named once, as one.
  const groups = new Map<string, string>();
  const proposals = all.slice(0, PDF_DETECT_PROPOSALS_MAX).map(({ blank, page }, at) => {
    const group = blank.group === null ? null : `${page}:${blank.group}`;
    const name =
      (group && groups.get(group)) ??
      (blank.label ? freeName(blank.label, taken) : BuiltFields.nameFor(blank.type, taken));
    taken.add(name);
    if (group) groups.set(group, name);
    return {
      key: `d${at}`,
      page,
      type: blank.type,
      rect: blank.rect,
      name,
      comb: blank.comb,
      option: blank.option,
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

/** The first of "Choice 1", "Choice 2", ... that none of `held` stands for. */
function freeChoice(held: ReadonlySet<string>): string {
  for (let n = 1; ; n += 1) if (!held.has(`Choice ${n}`)) return `Choice ${n}`;
}

/**
 * The fields the proposals make, each on the page `pageOf` names (building-fields.md "Detecting fields"): a radio
 * button stands for what it was read standing for, one its group's others stand for already taking the next number
 * ("Yes 2"), and one read standing for nothing the next free "Choice <n>" of its group.
 */
export function fieldsOf(
  proposals: readonly PdfFieldProposal[],
  pageOf: (index: number) => PageName | undefined,
  added: number,
): BuiltField[] {
  const made = proposals.flatMap((proposal) => {
    const page = pageOf(proposal.page);
    return page ? [{ proposal, field: fieldOf(proposal, page, added) }] : [];
  });
  const held = new Map<string, Set<string>>();
  const options = new Map<PdfFieldProposal, string>();
  // What was read is given first, so a choice numbered meets it.
  for (const read of [true, false])
    for (const { proposal, field } of made) {
      if (field.type !== 'radio' || Boolean(proposal.option) !== read) continue;
      const group =
        held.get(field.name) ?? held.set(field.name, new Set<string>()).get(field.name)!;
      const option = read ? freeName(proposal.option, group) : freeChoice(group);
      group.add(option);
      options.set(proposal, option);
    }
  return made.map(({ proposal, field }) =>
    field.type === 'radio' ? { ...field, option: options.get(proposal)! } : field,
  );
}
