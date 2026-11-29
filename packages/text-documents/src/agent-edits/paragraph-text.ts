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

/**
 * Replaces the paragraph's text `[from, to)` (UTF-16; runs of text only) with `text`: plain text takes the formatting
 * of the character before it; pieces carry their own.
 */
export function replaceParagraphText(
  paragraph: Y.XmlElement,
  from: number,
  to: number,
  text: string | readonly TextPiece[],
): void {
  const pieces = piecesOf(paragraph);
  // Where the text goes, decided before anything is removed: the run holding the character before `from`, else the
  // run starting at `from`, else a new run.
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
    if (start < end && p.node instanceof Y.XmlText) p.node.delete(start - p.from, end - start);
  }
  const written: readonly TextPiece[] =
    typeof text === 'string' ? [{ text, attributes }] : text.filter((p) => p.text !== '');
  if (written.length === 0) return;
  let run: Y.XmlText;
  let at: number;
  if (before) [run, at] = [before.node as Y.XmlText, from - before.from];
  else if (after) [run, at] = [after.node as Y.XmlText, 0];
  else {
    run = new Y.XmlText();
    paragraph.insert(pieces.filter((p) => p.to <= from).length, [run]);
    at = 0;
  }
  for (const piece of written) {
    run.insert(at, piece.text, { ...piece.attributes });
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
