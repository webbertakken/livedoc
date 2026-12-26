// A PDF without comments (docs/specs/035-pdf-documents/files-print-and-sync.md "PDF without comments"): a copy of the
// bake with the comments taken out, LiveDoc's and the file's own alike. Notes, replies, state replies and pop-ups
// leave; each other markup mark keeps its look and loses the words it carries as a comment, its rich text, its link
// to a pop-up and LiveDoc's private entry. A text box and a captioned line keep their words: those are their look.
// Links, fields and every annotation that is no markup stay as they are. A full rewrite of a copy: the bytes handed
// in are never touched.
import type { PdfDict, PDF } from '@libpdf/core';
import { COMMENTS_LEFT, type CommentsLeft } from '../comments-taken';
import { bareMark, commentWords, isMarkup, isReply, subtypeOf } from './comment-entries';
import { annotationsHeld, describeMarks, takeOutAnnotations } from './take-out-annotations';
import { TakenWords } from './taken-words';
import { openWriter } from './writer';

/** The copy, and what was taken out: notes, replies and state replies, and the marks whose words were. */
export type CommentsLeftOut = {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly notes: number;
  readonly replies: number;
  readonly words: number;
};

/** The marks that are nothing but a comment, typed or spoken, whatever icon stands for them. */
const NOTES: ReadonlySet<string> = new Set(['Text', 'Sound']);

/** What an annotation is to the copy: a comment, which leaves; a mark, which leaves its comment; or no part of one. */
function partOf(
  annotation: PdfDict,
  isListed: boolean,
): 'note' | 'reply' | 'popup' | 'mark' | null {
  const subtype = subtypeOf(annotation) ?? '';
  if (subtype === 'Popup') return 'popup';
  if (!isMarkup(annotation)) return null;
  if (isReply(annotation)) return 'reply';
  // A mark no page lists is one deleted, its comment with it.
  return NOTES.has(subtype) || !isListed ? 'note' : 'mark';
}

/** Takes the comments out of `pdf`; answers how many of each it took. */
function takeOutComments(pdf: PDF, words: TakenWords): Omit<CommentsLeftOut, 'bytes'> {
  const held = annotationsHeld(pdf);
  const counts = { note: 0, reply: 0, popup: 0, mark: 0 };
  const leaving: PdfDict[] = [];
  const marks: PdfDict[] = [];
  for (const [annotation, isListed] of held) {
    const part = partOf(annotation, isListed);
    if (!part) continue;
    counts[part] += 1;
    (part === 'mark' ? marks : leaving).push(annotation);
  }
  takeOutAnnotations(pdf, leaving, { held, words });
  let bared = 0;
  const wordless = new Map<PdfDict, readonly string[]>();
  for (const mark of marks) {
    const said = commentWords(pdf, mark);
    words.take(mark);
    const { hadComment, hadWords } = bareMark(pdf, mark);
    words.keep(mark);
    if (hadComment) bared += 1;
    if (hadWords) wordless.set(mark, said);
  }
  words.write(describeMarks(pdf, wordless));
  return { notes: counts.note, replies: counts.reply, words: bared };
}

/**
 * `bytes` (a bake of the open file) with its comments taken out, as a new file; null where the writer cannot read it
 * or write it.
 */
export async function withoutComments(
  bytes: Uint8Array,
  password: string | null,
): Promise<CommentsLeftOut | CommentsLeft | null> {
  const pdf = await openWriter(bytes, password);
  if (!pdf) return null;
  try {
    const words = new TakenWords(pdf);
    const counts = takeOutComments(pdf, words);
    const written = await words.saved(password);
    return written === null || written === COMMENTS_LEFT ? written : { bytes: written, ...counts };
  } catch {
    return null;
  }
}
