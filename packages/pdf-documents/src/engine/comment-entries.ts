// Which annotations a person comments with, what of one is its look, and what is the comment
// (docs/specs/035-pdf-documents/files-print-and-sync.md "PDF without comments").
import { PdfDict, PdfString, type PDF } from '@libpdf/core';
import { MARK_KIND_LABELS } from '../mark';
import { AREA_HIGHLIGHT_KEY, OVERLAY_FONT_KEY, PINNED_FILE_KEY } from './annotation-entries';
import { resolved } from './page-content';
import { LIVEDOC_ENTRY } from './write-threads';

/** The markup annotations (ISO 32000-2, 12.5.6.2, table 171), each as a person reads its kind. */
const MARKUP: Readonly<Record<string, string>> = {
  Text: MARK_KIND_LABELS.note,
  FreeText: MARK_KIND_LABELS.text,
  Line: MARK_KIND_LABELS.line,
  Square: MARK_KIND_LABELS.rectangle,
  Circle: MARK_KIND_LABELS.ellipse,
  Polygon: MARK_KIND_LABELS.polygon,
  PolyLine: MARK_KIND_LABELS.polyline,
  Highlight: MARK_KIND_LABELS.highlight,
  Underline: MARK_KIND_LABELS.underline,
  Squiggly: MARK_KIND_LABELS.squiggly,
  StrikeOut: MARK_KIND_LABELS.strikeout,
  Stamp: MARK_KIND_LABELS.stamp,
  Caret: MARK_KIND_LABELS.insert,
  Ink: MARK_KIND_LABELS.drawing,
  FileAttachment: 'Attached file',
  Sound: 'Sound',
  Redact: 'Redaction',
  Projection: 'Projection',
};

/** What an annotation is drawn by and found by; whatever else a mark holds is its comment's or its software's. */
const LOOK: ReadonlySet<string> = new Set([
  ...[
    'Type',
    'Subtype',
    'Rect',
    'P',
    'NM',
    'F',
    'AP',
    'AS',
    'OC',
    'Lang',
    'StructParent',
    'Rotate',
  ],
  ...[
    'C',
    'IC',
    'CA',
    'ca',
    'BM',
    'Border',
    'BS',
    'BE',
    'QuadPoints',
    'Vertices',
    'InkList',
    'Path',
  ],
  ...['L', 'LE', 'LL', 'LLE', 'LLO', 'Cap', 'CP', 'CO', 'Measure', 'IT', 'RD', 'CL', 'Name', 'Sy'],
  // A mark grouped with another is drawn as one with it.
  ...['IRT', 'RT'],
  // A typed text's style, and what a redaction draws when it is applied.
  ...['DA', 'DS', 'Q', 'RO', 'OverlayText', 'Repeat', OVERLAY_FONT_KEY],
  ...['FS', PINNED_FILE_KEY, AREA_HIGHLIGHT_KEY],
]);

/** What a mark carries as a comment: its words, their rich form, who made it, its subject, its pop-up, its thread. */
const COMMENT_KEYS = ['Contents', 'RC', 'T', 'Subj', 'Popup', LIVEDOC_ENTRY] as const;

export const subtypeOf = (annotation: PdfDict): string | undefined =>
  annotation.getName('Subtype')?.value;

export const isMarkup = (annotation: PdfDict): boolean =>
  Object.hasOwn(MARKUP, subtypeOf(annotation) ?? '');

export const markupLabel = (annotation: PdfDict): string => MARKUP[subtypeOf(annotation) ?? '']!;

/** Whether an annotation answers another (a reply or a state reply), not grouped with it. */
export const isReply = (annotation: PdfDict): boolean => {
  const kind = annotation.getName('RT')?.value;
  return annotation.has('IRT') && (kind === undefined || kind === 'R');
};

/** Whether a mark's words are what it shows: a text box's, a line's caption. */
const areWordsLook = (mark: PdfDict): boolean =>
  subtypeOf(mark) === 'FreeText' ||
  (subtypeOf(mark) === 'Line' && mark.getBool('Cap')?.value === true);

const textAt = (pdf: PDF, dict: PdfDict, key: string): string | null => {
  const value = resolved(pdf, dict.get(key));
  return value instanceof PdfString ? value.asString() : null;
};

/** The words of a comment; none of a link or a field, whose words are their own. */
export const commentWords = (pdf: PDF, annotation: PdfDict): string[] => {
  const words = isMarkup(annotation) ? textAt(pdf, annotation, 'Contents') : null;
  return words ? [words] : [];
};

/** What a mark is left as, its comment taken: whether it carried one, and whether it carried the comment's words. */
export type MarkBared = { readonly hadComment: boolean; readonly hadWords: boolean };

/** Takes from a mark everything but its look; a mark whose words are its look keeps those. */
export function bareMark(pdf: PDF, mark: PdfDict): MarkBared {
  const areLook = areWordsLook(mark);
  const isKept = (key: string) =>
    LOOK.has(key) || (areLook && (key === 'Contents' || key === 'RC'));
  const contents = textAt(pdf, mark, 'Contents');
  const file = resolved(pdf, mark.get('FS'));
  // A file described by its comment; a description of its own says what the file is.
  if (contents && file instanceof PdfDict && textAt(pdf, file, 'Desc') === contents)
    file.delete('Desc');
  const hadComment = COMMENT_KEYS.some((key) => mark.has(key) && !isKept(key));
  const hadWords = !areLook && (mark.has('Contents') || mark.has('RC'));
  for (const [key] of [...mark]) if (!isKept(key.value)) mark.delete(key);
  return { hadComment, hadWords };
}
