// Where a comment thread stands, as characters of a paragraph, and how that place is carried from the file's paragraph
// to the tab's (docs/specs/027-repositories/native-files.md "A text document", both moved: Comments). Offsets count
// UTF-16 code units of a paragraph's text as the merge reads it (merge-side.ts `paragraphText`).
import * as Y from 'yjs';
import { diffSequences, editsWithin } from '../compare/compare-diff';
import { LiveThreads, type TextDocumentThread } from '../live/live-threads';
import { childText, pairWithBase, paragraphText } from './merge-side';

/** A place in a paragraph: the paragraph, and the characters of its text before the place. */
export type ParagraphPlace = { readonly paragraph: Y.XmlElement; readonly offset: number };

/** A thread's stretch as places. */
export type ThreadPlace = { readonly start: ParagraphPlace; readonly end: ParagraphPlace };

/** The characters of a paragraph's text before its child at `index`. */
function offsetOfChild(paragraph: Y.XmlElement, index: number): number {
  return paragraph
    .toArray()
    .slice(0, index)
    .reduce((at, child) => at + childText(child).length, 0);
}

/** An absolute position as a place in one of `paragraphs`; null where it stands in none of them. */
function placeOf(
  position: Y.AbsolutePosition,
  paragraphs: ReadonlyMap<unknown, Y.XmlElement>,
): ParagraphPlace | null {
  const { type, index } = position;
  const itself = paragraphs.get(type);
  if (itself) return { paragraph: itself, offset: offsetOfChild(itself, index) };
  const paragraph = paragraphs.get(type instanceof Y.XmlText ? type.parent : null);
  if (!paragraph) return null;
  const child = paragraph.toArray().indexOf(type as Y.XmlText);
  return { paragraph, offset: offsetOfChild(paragraph, child) + index };
}

/** A thread's stretch as places in `paragraphs`; null when its start stands in none of them. */
export function threadPlace(
  doc: Y.Doc,
  thread: TextDocumentThread,
  paragraphs: readonly Y.XmlElement[],
): ThreadPlace | null {
  const lookup = new Map<unknown, Y.XmlElement>(paragraphs.map((p) => [p, p]));
  const anchor = LiveThreads.anchor(doc, thread);
  if (!anchor) return null;
  const start = placeOf(anchor.start, lookup);
  if (!start) return null;
  const end = placeOf(anchor.end, lookup);
  const backwards = end?.paragraph === start.paragraph && end.offset < start.offset;
  return { start, end: end && !backwards ? end : start };
}

/** Paragraph texts paired, equal ones in order, then by likeness: index into `a` → index into `b`. */
export const pairedTexts = (a: readonly string[], b: readonly string[]): Map<number, number> =>
  pairWithBase(
    a.map((text) => ({ kind: 'paragraph', text })),
    b.map((text) => ({ kind: 'paragraph', text })),
  );

/** Each of the file's paragraphs the tab still holds, as `pairedTexts` pairs them: file → tab. */
export function pairedParagraphs(
  file: readonly Y.XmlElement[],
  ours: readonly Y.XmlElement[],
): Map<Y.XmlElement, Y.XmlElement> {
  const pairs = pairedTexts(file.map(paragraphText), ours.map(paragraphText));
  return new Map([...pairs].map(([i, j]) => [file[i]!, ours[j]!]));
}

/**
 * An offset of the file's paragraph text in the tab's paragraph text: a start before the first character both hold
 * at or after it, an end after the last both hold before it; with none, the paragraph's start or end.
 */
export function carriedOffset(
  fileText: string,
  oursText: string,
  offset: number,
  edge: 'start' | 'end',
): number {
  if (fileText === oursText) return offset;
  const [a, b] = [fileText.split(''), oursText.split('')];
  const pairs: [number, number][] = [];
  for (const op of diffSequences(
    a,
    b,
    (x, y) => x === y,
    editsWithin(Math.max(a.length, b.length)),
  ))
    if (op.kind === 'same') pairs.push([op.a, op.b]);
  if (edge === 'start') return pairs.find(([i]) => i >= offset)?.[1] ?? oursText.length;
  const before = pairs.filter(([i]) => i < offset).pop();
  return before ? before[1] + 1 : 0;
}

/** A place in a paragraph as a position of the live state: inside a run where one holds it, else between children. */
export function positionAt(
  paragraph: Y.XmlElement,
  offset: number,
): { type: Y.XmlText | Y.XmlElement; index: number } {
  let at = 0;
  const children = paragraph.toArray();
  for (let i = 0; i < children.length; i++) {
    const child = children[i]!;
    const length = childText(child).length;
    if (child instanceof Y.XmlText && offset <= at + length)
      return { type: child, index: Math.max(0, offset - at) };
    if (offset <= at) return { type: paragraph, index: i };
    at += length;
  }
  return { type: paragraph, index: children.length };
}

/** A stretch as it read where it was: its start's and end's paragraph text and offset there. */
export type StretchRead = {
  readonly start: { readonly text: string; readonly offset: number };
  readonly end: { readonly text: string; readonly offset: number };
  /** Its end is in its start's paragraph. */
  readonly oneParagraph: boolean;
};

/** A thread's place in the live state: its start and end, and the words between where they share a paragraph. */
export type CarriedAnchor = {
  readonly start: Uint8Array;
  readonly end: Uint8Array;
  readonly quote: string | null;
};

/** A stretch as it read, as ours: in `to.start`, its end in `to.end` (null: none, so its start paragraph's end). */
export function carriedAnchor(
  read: StretchRead,
  to: { readonly start: Y.XmlElement; readonly end: Y.XmlElement | null },
): CarriedAnchor {
  const text = paragraphText(to.start);
  const from = carriedOffset(read.start.text, text, read.start.offset, 'start');
  const [last, until] = read.oneParagraph
    ? [to.start, carriedOffset(read.start.text, text, read.end.offset, 'end')]
    : to.end
      ? [to.end, carriedOffset(read.end.text, paragraphText(to.end), read.end.offset, 'end')]
      : [to.start, text.length];
  const at = last === to.start && until < from ? from : until;
  const relative = (place: { type: Y.XmlText | Y.XmlElement; index: number }, assoc: number) =>
    Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(place.type, place.index, assoc));
  return {
    start: relative(positionAt(to.start, from), 0),
    end: relative(positionAt(last, at), -1),
    quote: last === to.start ? text.slice(from, at) : null,
  };
}

/** A thread's place as it reads now, to be carried. */
export const stretchRead = ({ start, end }: ThreadPlace): StretchRead => ({
  start: { text: paragraphText(start.paragraph), offset: start.offset },
  end: { text: paragraphText(end.paragraph), offset: end.offset },
  oneParagraph: start.paragraph === end.paragraph,
});
