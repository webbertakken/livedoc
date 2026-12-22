// A mark's Properties (docs/specs/035-pdf-documents/marks.md "Changing a mark": Properties): what the side panel reads
// of one mark, in order; its subject changed as one change under the person's own origin, so it is one step of their
// undo; its Angle as the field shows it and as typed (Rotate); and its look given to its kind's tool, "Make this look
// the default".
import type * as Y from 'yjs';
import {
  Mark as Marks,
  MARK_KIND_LABELS,
  MarkTurn,
  PageReading,
  PDF_MARK_SUBJECT_MAX_CHARS,
  PdfChange,
  type LineStyle,
  type Mark,
  type NoteGlyph,
  type PdfThreadState,
} from '@livedoc/pdf-documents';
import { colourName } from '@/components/colour/colour-options';
import { adopting, changeAsOne, markIn } from './pdf-mark-change';
import {
  isEndedKind,
  isFilledKind,
  isLinedKind,
  isSizedKind,
  setMarkColour,
  setMarkLine,
  setMarkPart,
  type LookedKind,
} from './pdf-mark-looks';
import { fillOf, fontOf, lineEndOf, lineStyleOf, sizeOf, widthOf } from './pdf-mark-restyle';
import { pdfSizeText } from './pdf-pill';
import { stampWhen } from './pdf-stamp';

/** One row the panel reads: its label and its value, as a person reads it. */
export type PropertyRow = { readonly label: string; readonly value: string };

/** Each line style as Format > Line style names it. */
const STYLE_NAMES: Readonly<Record<LineStyle, string>> = {
  solid: 'Solid',
  dashed: 'Dashed',
  dotted: 'Dotted',
  'dash-dot': 'Dash dot',
  'long-dashes': 'Long dashes',
};

/** A mark's words: a Text's or a Callout's typed, a text mark's covered, a stamp's lines; null for none. */
function wordsOf(mark: Mark): string | null {
  if (Marks.isTyped(mark)) return mark.words || null;
  if (Marks.isText(mark)) return mark.text || null;
  return mark.kind === 'stamp' ? mark.lines.join(' ') : null;
}

/**
 * The rows around the fields: Kind and Author before the subject's; its dates, colour and opacity after it; and below
 * the Angle's (where the mark has one) its line, fill and words.
 */
export function propertyRows(mark: Mark): {
  before: PropertyRow[];
  after: PropertyRow[];
  last: PropertyRow[];
} {
  const width = widthOf(mark);
  const style = lineStyleOf(mark);
  const fill = fillOf(mark);
  const words = wordsOf(mark);
  return {
    before: [
      { label: 'Kind', value: MARK_KIND_LABELS[mark.kind] },
      { label: 'Author', value: mark.author.trim() || 'Unknown' },
    ],
    after: [
      { label: 'Made', value: stampWhen(mark.createdAt) },
      { label: 'Changed', value: stampWhen(mark.modifiedAt) },
      { label: 'Colour', value: colourName(mark.colour) },
      { label: 'Opacity', value: `${Math.round(mark.opacity * 100)}%` },
    ],
    last: [
      ...(width === undefined ? [] : [{ label: 'Line width', value: `${width} pt` }]),
      ...(style === undefined ? [] : [{ label: 'Line style', value: STYLE_NAMES[style] }]),
      ...(fill === undefined ? [] : [{ label: 'Fill', value: fill ? colourName(fill) : 'None' }]),
      ...(words === null ? [] : [{ label: 'Words', value: words }]),
      { label: 'Locked', value: mark.locked ? 'Yes' : 'No' },
      ...(mark.kind === 'pinned'
        ? [
            { label: 'File', value: mark.file.name },
            { label: 'Size', value: pdfSizeText(mark.file.size) },
          ]
        : []),
    ],
  };
}

/**
 * A mark's Angle as its field shows it, whole degrees as the mark stands on its page as it reads, the file turning the
 * page `pageTurn` (marks.md "Changing a mark": Rotate, Properties' Angle; "On a page the file turns"); null for a mark
 * with no box to turn.
 */
export const angleShown = (mark: Mark, pageTurn: number): string | null =>
  Marks.turnsByBox(mark)
    ? String(PageReading.angleAsRead(pageTurn, MarkTurn.angleOf(mark)) ?? 0)
    : null;

/** An Angle given as a page the file turns `pageTurn` reads, as the mark stands on the page: whole degrees, 0 upright. */
export const angleOnPage = (read: number, pageTurn: number): number =>
  PageReading.angleOnPage(pageTurn, read) ?? 0;

/** The angle typed into the Angle field, taken to the nearest 15° within 0 to 359; null for what is no number. */
export function angleTyped(typed: string): number | null {
  const bare = typed.trim().replace(/°$/, '').trim();
  const degrees = bare === '' ? Number.NaN : Number(bare);
  return Number.isFinite(degrees) ? (MarkTurn.snap(degrees) ?? 0) : null;
}

/** Properties' History (marks.md "Changing a mark"): each state the mark's thread was given, oldest first, as
 *  "Accepted · Kim · <when>", a file's giver as "Kim (from the file)" or "From the file". */
export const historyLines = (states: readonly PdfThreadState[]): string[] =>
  states.map(({ state, at, by }) => {
    const giver = by.fromFile
      ? by.name
        ? `${by.name} (from the file)`
        : 'From the file'
      : by.name;
    return `${state} · ${giver} · ${stampWhen(at)}`;
  });

/** A mark's subject as the field shows it: its own, else its kind's name. */
export const subjectShown = (mark: Mark): string => mark.subject ?? MARK_KIND_LABELS[mark.kind];

/**
 * A mark's subject changed as one change, `now` its time of change: trimmed and cut to its most, and its kind's name or
 * nothing taking it back to none. Answers whether it changed, with whether it was cleared; null where nothing changed.
 */
export function changeSubject(
  doc: Y.Doc,
  id: string,
  typed: string,
  now: number,
  fileOwn: ReadonlyMap<string, Mark>,
): { cleared: boolean } | null {
  const mark = markIn(doc, id, fileOwn);
  if (!mark) return null;
  const trimmed = typed.trim().slice(0, PDF_MARK_SUBJECT_MAX_CHARS).trim();
  const subject = trimmed === MARK_KIND_LABELS[mark.kind] ? '' : trimmed;
  if (subject === (mark.subject ?? '')) return null;
  const change: PdfChange = subject
    ? PdfChange.changeMark(id, { subject, modifiedAt: now })
    : { root: 'marks', id, set: { modifiedAt: now }, unset: ['subject'] };
  return changeAsOne(doc, [...adopting(doc, mark), change]) ? { cleared: !subject } : null;
}

/** Whether "Make this look the default" is offered for a mark: every kind but a stamp, whose colour is its own. */
export const mayDefaultLook = (mark: Mark): mark is Mark & { kind: LookedKind } =>
  mark.kind !== 'stamp';

/**
 * The mark's colour and opacity, and its width, line style, fill, last end, font and size where its kind's tool keeps
 * them, made its tool's look.
 */
export function defaultLook(mark: Mark): void {
  if (!mayDefaultLook(mark)) return;
  setMarkColour(mark.kind, mark.colour);
  setMarkPart(mark.kind, { opacity: mark.opacity });
  if (isEndedKind(mark.kind)) setMarkPart(mark.kind, { lineEnd: lineEndOf(mark) ?? null });
  if (isSizedKind(mark.kind)) {
    setMarkPart(mark.kind, { font: fontOf(mark) ?? null });
    setMarkPart(mark.kind, { size: sizeOf(mark) ?? null });
  }
  if (!isLinedKind(mark.kind)) return;
  const width = widthOf(mark);
  if (width !== undefined) setMarkLine(mark.kind, { width });
  setMarkLine(mark.kind, { lineStyle: lineStyleOf(mark) ?? 'solid' });
  if (isFilledKind(mark.kind)) setMarkLine(mark.kind, { fill: fillOf(mark) ?? null });
}

/** Each Note glyph as a person reads it (marks.md "Changing a mark"). */
export const NOTE_GLYPH_LABELS: Readonly<Record<NoteGlyph, string>> = {
  comment: 'Comment',
  note: 'Note',
  help: 'Help',
  key: 'Key',
  insert: 'Insert',
  paragraph: 'Paragraph',
  'new-paragraph': 'New paragraph',
};

/** A Note's glyph changed as one change, `now` its time of change, Comment held as none; whether it changed. */
export function changeGlyph(
  doc: Y.Doc,
  id: string,
  glyph: NoteGlyph,
  now: number,
  fileOwn: ReadonlyMap<string, Mark>,
): boolean {
  const mark = markIn(doc, id, fileOwn);
  if (!mark || mark.kind !== 'note' || (mark.glyph ?? 'comment') === glyph) return false;
  const change: PdfChange =
    glyph === 'comment'
      ? { root: 'marks', id, set: { modifiedAt: now }, unset: ['glyph'] }
      : PdfChange.changeMark(id, { glyph, modifiedAt: now });
  return changeAsOne(doc, [...adopting(doc, mark), change]);
}
