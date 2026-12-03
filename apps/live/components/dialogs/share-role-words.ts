// What each role lets people do, in the words of the kinds a pass opens (docs/specs/013-workspace/share-roles.md
// "Share links"): a drawing's words on a drawing, a text document's, a spreadsheet's or a PDF's on theirs, and general
// words where the pass opens other kinds or several.
import type { ShareRole } from '@/lib/api-client';

/** The words a family of kinds gives each role. */
export type RoleWords = Readonly<Record<ShareRole, string>>;

const DRAWING: RoleWords = {
  edit: 'Draws with you in real time.',
  participate: "Adds stickies, writes and votes. Can't reshape the board.",
  view: "Watches, pans and zooms. Can't comment, vote or change a thing.",
};

const TEXT_DOCUMENT: RoleWords = {
  edit: 'Writes and edits with you in real time.',
  participate: "Comments and suggests changes. Can't edit the text.",
  view: "Reads and finds words. Can't comment or change a thing.",
};

const SPREADSHEET: RoleWords = {
  edit: 'Edits cells, formats and sheets with you in real time.',
  participate: "Fills in values and comments. Can't format or change sheets.",
  view: "Reads, finds and filters their own view. Can't change a cell.",
};

const PDF: RoleWords = {
  edit: 'Edits pages and reviews with you in real time.',
  participate: "Marks, comments, fills in and signs. Can't change the pages.",
  view: "Reads, finds and copies text. Can't mark or comment.",
};

const GENERAL: RoleWords = {
  edit: 'Changes everything with you in real time.',
  participate: "Comments and adds their own work. Can't change the rest.",
  view: "Reads along. Can't change a thing.",
};

/** A tab's family of words: a tab with no kind is a drawing, as every tab written before kinds is. */
const familyOf = (kind: string | undefined): RoleWords => {
  switch (kind ?? 'diagram') {
    case 'diagram':
    case 'event-storming':
      return DRAWING;
    case 'text-document':
      return TEXT_DOCUMENT;
    case 'sheet':
      return SPREADSHEET;
    case 'pdf':
      return PDF;
    default:
      return GENERAL;
  }
};

/** The role words for the tabs a pass opens: theirs where they share one family, else the general words. */
export function roleWordsFor(opened: readonly { readonly kind?: string }[]): RoleWords {
  const families = new Set(opened.map((tab) => familyOf(tab.kind)));
  const [only] = families;
  return families.size === 1 && only ? only : GENERAL;
}
