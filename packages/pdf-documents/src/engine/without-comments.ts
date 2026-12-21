// A PDF without comments (docs/specs/035-pdf-documents/files-print-and-sync.md "PDF without comments"): a copy of the
// bake with the comments taken out, LiveDoc's and the file's own alike. Notes, replies, state replies and pop-ups
// leave; each other markup mark keeps its look and loses the words it carries as a comment, its rich text, its link
// to a pop-up and LiveDoc's private entry. A text box and a captioned line keep their words: those are their look.
// Links, fields and every annotation that is no markup stay as they are. A full rewrite of a copy: the bytes handed
// in are never touched.
import { PdfArray, PdfDict, PdfRef, type PDF, type PdfObject } from '@libpdf/core';
import { holdList } from './page-annotations';
import { openWriter } from './writer';
import { LIVEDOC_ENTRY } from './write-threads';

/** The copy, and what was taken out: notes, replies and state replies, and the marks whose words were. */
export type CommentsLeftOut = {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly notes: number;
  readonly replies: number;
  readonly words: number;
};

/** The markup annotations (ISO 32000-1, 12.5.6.2, table 170): those that carry a comment's words. */
const MARKUP = new Set([
  'Text',
  'FreeText',
  'Line',
  'Square',
  'Circle',
  'Polygon',
  'PolyLine',
  'Highlight',
  'Underline',
  'Squiggly',
  'StrikeOut',
  'Stamp',
  'Caret',
  'Ink',
  'FileAttachment',
  'Sound',
  'Redact',
  'Projection',
]);

/** What a mark carries as a comment: its words, their rich form, its pop-up, and LiveDoc's entry for a thread. */
const COMMENT_KEYS = ['Contents', 'RC', 'Popup', LIVEDOC_ENTRY] as const;

const dictOf = (pdf: PDF, entry: PdfObject): PdfDict | null => {
  const dict = entry instanceof PdfRef ? pdf.getObject(entry) : entry;
  return dict instanceof PdfDict ? dict : null;
};

/** Whether an annotation answers another (a reply or a state reply), not grouped with it. */
const isReply = (dict: PdfDict): boolean => {
  const kind = dict.getName('RT')?.value;
  return dict.has('IRT') && (kind === undefined || kind === 'R');
};

/** Whether a mark's words are what it shows: a text box's, a line's caption. */
const wordsAreLook = (subtype: string | undefined, dict: PdfDict): boolean =>
  subtype === 'FreeText' || (subtype === 'Line' && dict.getBool('Cap')?.value === true);

/** What one annotation becomes: left out as a note, a reply or a pop-up, or kept, its comment words taken. */
function leaveOut(dict: PdfDict): 'note' | 'reply' | 'popup' | 'words' | 'kept' {
  const subtype = dict.getName('Subtype')?.value;
  if (isReply(dict)) return 'reply';
  if (subtype === 'Text') return 'note';
  if (subtype === 'Popup') return 'popup';
  if (!subtype || !MARKUP.has(subtype) || wordsAreLook(subtype, dict)) return 'kept';
  const carried = COMMENT_KEYS.filter((key) => dict.has(key));
  for (const key of carried) dict.delete(key);
  return carried.length > 0 ? 'words' : 'kept';
}

/**
 * `bytes` (a bake of the open file) with its comments taken out, as a new file; null where the writer cannot read it
 * or write it.
 */
export async function withoutComments(
  bytes: Uint8Array,
  password: string | null,
): Promise<CommentsLeftOut | null> {
  const pdf = await openWriter(bytes, password);
  if (!pdf) return null;
  try {
    const counts = { note: 0, reply: 0, popup: 0, words: 0, kept: 0 };
    for (const page of pdf.getPages()) {
      holdList(pdf, page);
      const list = page.dict.getArray('Annots');
      if (!list) continue;
      const kept = list.toArray().filter((entry) => {
        const dict = dictOf(pdf, entry);
        const becomes = dict ? leaveOut(dict) : 'kept';
        counts[becomes] += 1;
        return becomes === 'words' || becomes === 'kept';
      });
      page.dict.set('Annots', new PdfArray(kept));
    }
    return {
      bytes: (await pdf.save()) as Uint8Array<ArrayBuffer>,
      notes: counts.note,
      replies: counts.reply,
      words: counts.words,
    };
  } catch {
    return null;
  }
}
