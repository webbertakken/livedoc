// A paragraph's characters changed in place (docs/specs/027-repositories/native-files.md "A text document", both
// moved): a stretch of its text, never an object, replaced by plain text that takes the formatting of the character
// before it, as an `edit` operation's text does, so what the tab holds around it keeps its identity and formatting.
import * as Y from 'yjs';
import { SUGGESTION_MARKS } from '../live/live-names';
import { childText } from './merge-side';

type Piece = {
  readonly node: Y.XmlText | Y.XmlElement | Y.XmlHook;
  readonly from: number;
  readonly to: number;
};

/** The paragraph's children with where each stands in its text (UTF-16), an element as one character. */
function piecesOf(paragraph: Y.XmlElement): Piece[] {
  let at = 0;
  return paragraph.toArray().map((node) => {
    const size = childText(node).length;
    const piece = { node, from: at, to: at + size };
    at += size;
    return piece;
  });
}

/** The attributes of a run's character at `offset`, a suggestion's marks left out. */
function attributesAt(run: Y.XmlText, offset: number): Record<string, unknown> {
  let at = 0;
  for (const op of run.toDelta() as { insert: unknown; attributes?: Record<string, unknown> }[]) {
    const size = typeof op.insert === 'string' ? op.insert.length : 1;
    if (offset < at + size) {
      const attributes = { ...op.attributes };
      for (const mark of SUGGESTION_MARKS) delete attributes[mark];
      return attributes;
    }
    at += size;
  }
  return {};
}

/** Text written with formatting of its own: exactly these attributes, nothing inherited from around it. */
export type TextPiece = {
  readonly text: string;
  readonly attributes: Readonly<Record<string, unknown>>;
};

/** An object written in a line: an element not yet in a document. */
export type ObjectPiece = { readonly object: Y.XmlElement };

/** Writes `text` at `offset`: into the run holding the character before it, else the run starting there, else a new run. */
function insertTextAt(
  paragraph: Y.XmlElement,
  offset: number,
  text: string,
  attributes: Readonly<Record<string, unknown>>,
): void {
  const pieces = piecesOf(paragraph);
  const before = pieces.find(
    (p) => p.node instanceof Y.XmlText && p.from < offset && offset <= p.to,
  );
  const after = pieces.find(
    (p) => p.node instanceof Y.XmlText && p.from === offset && p.to > offset,
  );
  if (before) (before.node as Y.XmlText).insert(offset - before.from, text, { ...attributes });
  else if (after) (after.node as Y.XmlText).insert(0, text, { ...attributes });
  else {
    const run = new Y.XmlText();
    paragraph.insert(pieces.filter((p) => p.to <= offset).length, [run]);
    run.insert(0, text, { ...attributes });
  }
}

/** Puts an object at `offset` (UTF-16) of the paragraph's text, splitting the run it falls inside. */
export function insertObject(paragraph: Y.XmlElement, offset: number, object: Y.XmlElement): void {
  const pieces = piecesOf(paragraph);
  const inside = pieces.find(
    (p) => p.node instanceof Y.XmlText && p.from < offset && offset < p.to,
  );
  if (!inside) {
    paragraph.insert(pieces.filter((p) => p.to <= offset).length, [object]);
    return;
  }
  const run = inside.node as Y.XmlText;
  const cut = offset - inside.from;
  const tail: { insert: string; attributes?: Record<string, unknown> }[] = [];
  let at = 0;
  for (const op of run.toDelta() as { insert: unknown; attributes?: Record<string, unknown> }[]) {
    const text = typeof op.insert === 'string' ? op.insert : '';
    const size = typeof op.insert === 'string' ? op.insert.length : 1;
    if (at + size > cut && text !== '')
      tail.push({
        insert: text.slice(Math.max(0, cut - at)),
        ...(op.attributes ? { attributes: op.attributes } : {}),
      });
    at += size;
  }
  run.delete(cut, run.length - cut);
  const rest = new Y.XmlText();
  const index = paragraph.toArray().indexOf(run) + 1;
  paragraph.insert(index, [object, rest]);
  rest.applyDelta(tail);
}

/**
 * Replaces the paragraph's `[from, to)` (UTF-16) with `text`: its text and the objects inside it go; plain text takes
 * the formatting of the character before it; pieces carry their own, objects written in their place.
 */
export function replaceParagraphText(
  paragraph: Y.XmlElement,
  from: number,
  to: number,
  text: string | readonly (TextPiece | ObjectPiece)[],
): void {
  const pieces = piecesOf(paragraph);
  // The formatting plain text takes, read before anything is removed: the character before `from`, else at it.
  const before = pieces.find((p) => p.node instanceof Y.XmlText && p.from < from && from <= p.to);
  const after = pieces.find((p) => p.node instanceof Y.XmlText && p.from === from && p.to > from);
  const attributes = before
    ? attributesAt(before.node as Y.XmlText, from - before.from - 1)
    : after
      ? attributesAt(after.node as Y.XmlText, 0)
      : {};
  for (const p of [...pieces].reverse()) {
    const start = Math.max(p.from, from);
    const end = Math.min(p.to, to);
    if (start >= end) continue;
    if (p.node instanceof Y.XmlText) p.node.delete(start - p.from, end - start);
    else paragraph.delete(paragraph.toArray().indexOf(p.node), 1);
  }
  const written = typeof text === 'string' ? [{ text, attributes }] : text;
  let at = from;
  for (const piece of written)
    if ('object' in piece) {
      insertObject(paragraph, at, piece.object);
      at += 1;
    } else if (piece.text !== '') {
      insertTextAt(paragraph, at, piece.text, piece.attributes);
      at += piece.text.length;
    }
}

/** Sets the marks of `attributes` on the paragraph's text `[from, to)` (UTF-16; runs only); a null mark is removed. */
export function formatParagraphText(
  paragraph: Y.XmlElement,
  from: number,
  to: number,
  attributes: Readonly<Record<string, unknown>>,
): void {
  for (const p of piecesOf(paragraph)) {
    const start = Math.max(p.from, from);
    const end = Math.min(p.to, to);
    if (start < end && p.node instanceof Y.XmlText)
      p.node.format(start - p.from, end - start, { ...attributes });
  }
}
