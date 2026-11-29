// A paragraph's characters changed in place (docs/specs/027-repositories/native-files.md "A text document", both
// moved): a stretch of its text, never an object, replaced by plain text that takes the formatting of the character
// before it, as an `edit` operation's text does, so what the tab holds around it keeps its identity and formatting.
import * as Y from 'yjs';
import { SUGGESTION_MARKS } from '../live/live-names';
import { runText } from './merge-side';

type Piece = {
  readonly node: Y.XmlText | Y.XmlElement | Y.XmlHook;
  readonly from: number;
  readonly to: number;
};

/** The paragraph's children with where each stands in its text (UTF-16), an element as one character. */
function piecesOf(paragraph: Y.XmlElement): Piece[] {
  let at = 0;
  return paragraph.toArray().map((node) => {
    const size = node instanceof Y.XmlText ? runText(node).length : 1;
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

/** Replaces the paragraph's text `[from, to)` (UTF-16; runs of text only) with `text`. */
export function replaceParagraphText(
  paragraph: Y.XmlElement,
  from: number,
  to: number,
  text: string,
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
  if (text === '') return;
  if (before) (before.node as Y.XmlText).insert(from - before.from, text, attributes);
  else if (after) (after.node as Y.XmlText).insert(0, text, attributes);
  else {
    const run = new Y.XmlText();
    const index = pieces.filter((p) => p.to <= from).length;
    paragraph.insert(index, [run]);
    run.insert(0, text);
  }
}
