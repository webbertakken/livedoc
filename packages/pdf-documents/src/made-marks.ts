// Marks made from a page's text or a place on it (docs/specs/035-pdf-documents/marks.md "Making a mark"; comments.md
// "Anchors"): a text mark over a selection, a highlight with its thread begun, and a Note with its thread, each in one
// change of the live changes, which names its stored file the first time anything is changed (live-editing-and-
// storage.md "The layout"). The editor makes them from a person's press and selection, an agent's changeset from the
// text it names (agents.md "Changesets"), alike.
import type * as Y from 'yjs';
import {
  standardColours,
  type BlobKey,
  type OfficeComment,
  type StandardColourName,
} from '@livedoc/document';
import type { PagePoint, TextSelection } from './engine-contract';
import { PDF_NOTE_SIZE_PT } from './limits';
import { PdfLiveChanges, type PdfLimitRefusal } from './live-changes';
import { Mark, type Box, type TextMarkKind } from './mark';
import type { PageName } from './page-name';
import { PageReading } from './page-reading';
import { PdfThreads } from './threads';

/** A mark's look as the file holds it: `#rrggbb` and 0.1 to 1. */
export type TextMarkLook = { readonly colour: string; readonly opacity: number };

const on = (tone: 'soft' | 'strong', name: StandardColourName): TextMarkLook => ({
  colour: standardColours(tone, 'light').find((colour) => colour.name === name)!.hex,
  opacity: 1,
});

/** (default) Each kind's first look: a highlight in the soft tone, the line marks in the strong, for light paper. */
export const TEXT_MARK_LOOKS: Readonly<Record<TextMarkKind, TextMarkLook>> = {
  highlight: on('soft', 'yellow'),
  underline: on('strong', 'green'),
  strikeout: on('strong', 'red'),
  squiggly: on('strong', 'blue'),
};

/** (default) The comment colour: the highlight's first look, the soft yellow, as Acrobat's comment highlight is. */
export const COMMENT_LOOK: TextMarkLook = TEXT_MARK_LOOKS.highlight;

/** (default) A Note's first look: the comment colour, at full opacity. */
export const NOTE_LOOK: TextMarkLook = { colour: COMMENT_LOOK.colour, opacity: 1 };

/** Where a mark is made: its page, and the stored file the live changes name. */
export type MarkWhere = {
  readonly page: PageName;
  readonly stored: { blob: BlobKey; pages: number };
};

/** Who makes a mark, when, and its id. */
export type MarkBy = {
  readonly author: string;
  readonly authorKey?: string | null;
  readonly now: number;
  readonly id: string;
};

export type TextMarkMade =
  { ok: true; mark: Mark } | { ok: false; reason: PdfLimitRefusal | 'no_text' };

export type NoteMade =
  | { readonly ok: true; readonly mark: Mark }
  | { readonly ok: false; readonly reason: PdfLimitRefusal | 'no_note' };

/** The mark added, the state naming its stored file first; the refusal of the live changes where it is not. */
function added(doc: Y.Doc, where: MarkWhere, mark: Mark, origin: unknown): PdfLimitRefusal | null {
  if (!PdfLiveChanges.stored(doc)) PdfLiveChanges.setStored(doc, where.stored, origin);
  return PdfLiveChanges.addMark(doc, mark, origin);
}

export const MadeMarks = {
  /** A text mark of `kind` over the selection, in `look`: one change, or why none was made. */
  text: (
    doc: Y.Doc,
    kind: TextMarkKind,
    where: MarkWhere,
    selection: TextSelection | null,
    by: MarkBy,
    look: TextMarkLook,
    origin: unknown,
  ): TextMarkMade => {
    if (!selection || selection.quads.length === 0) return { ok: false, reason: 'no_text' };
    const mark = Mark.ofText(kind, {
      id: by.id,
      page: where.page,
      quads: selection.quads,
      text: selection.text,
      ...look,
      author: by.author,
      ...Mark.keyed(by.authorKey),
      createdAt: by.now,
    });
    if (!mark) return { ok: false, reason: 'no_text' };
    let refusal: PdfLimitRefusal | null = null;
    doc.transact(() => {
      refusal = added(doc, where, mark, origin);
    }, origin);
    return refusal ? { ok: false, reason: refusal } : { ok: true, mark };
  },

  /** A highlight in the comment colour over the selection, its thread begun with `comment`, in one change. */
  commented: (
    doc: Y.Doc,
    where: MarkWhere,
    selection: TextSelection,
    by: MarkBy,
    comment: OfficeComment,
    origin: unknown,
  ): TextMarkMade => {
    let made: TextMarkMade = { ok: false, reason: 'no_text' };
    doc.transact(() => {
      made = MadeMarks.text(doc, 'highlight', where, selection, by, COMMENT_LOOK, origin);
      if (made.ok) PdfThreads.begin(doc, made.mark.id, comment, origin);
    }, origin);
    return made;
  },

  /**
   * Where a glyph placed by a press lies (a Note's, a Pinned file's): its top left at the press as the page reads, held
   * on the page as it reads, standing at the page's turn.
   */
  placeNote: (onPage: PagePoint, reading: PageReading): { rect: Box; turn?: number } => {
    const [left, bottom, right, top] = PageReading.box(reading);
    const at = PageReading.fromPage(reading, onPage);
    const x = Math.max(left, Math.min(at.x, right - PDF_NOTE_SIZE_PT));
    const y = Math.max(bottom + PDF_NOTE_SIZE_PT, Math.min(at.y, top));
    return PageReading.placed(reading, [x, y - PDF_NOTE_SIZE_PT, x + PDF_NOTE_SIZE_PT, y]);
  },

  /** A Note at `at` on the page as it reads, its thread begun with `comment`: one change, or why none was made. */
  note: (
    doc: Y.Doc,
    where: MarkWhere & { readonly reading: PageReading },
    at: PagePoint,
    by: MarkBy,
    comment: OfficeComment,
    origin: unknown,
  ): NoteMade => {
    const mark = Mark.note({
      id: by.id,
      page: where.page,
      ...MadeMarks.placeNote(at, where.reading),
      ...NOTE_LOOK,
      author: by.author,
      ...Mark.keyed(by.authorKey),
      createdAt: by.now,
    });
    if (!mark) return { ok: false, reason: 'no_note' };
    let refusal: PdfLimitRefusal | null = null;
    doc.transact(() => {
      refusal = added(doc, where, mark, origin);
      if (!refusal) PdfThreads.begin(doc, mark.id, comment, origin);
    }, origin);
    return refusal ? { ok: false, reason: refusal } : { ok: true, mark };
  },
} as const;
