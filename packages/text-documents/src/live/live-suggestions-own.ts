// The writing as plain values (docs/specs/034-text-documents/review.md "How a suggestion is kept", the room's judge): a
// Participant's update is theirs when, their own suggestions rejected as Reject does it, this reading is the same before
// and after it.
import * as Y from 'yjs';
import {
  CELL_MERGE,
  CELL_SPLIT,
  DELETION_MARK,
  INSERTION_MARK,
  PARAGRAPH_FORMAT_CHANGE,
  SUGGESTION_MARKS,
  TABLE_CELL,
  TABLE_HEADER,
} from './live-names';
import { isWellFormedCellMerge, isWellFormedCellSplit } from './live-cell-reshapes';
import {
  canonical,
  deltaOf,
  elementsOf,
  isSuggestionMark,
  isWellFormedMark,
} from './live-suggestion-marks';

type PlainText = { readonly text: { insert: string; attributes: Record<string, unknown> }[] };
type PlainElement = {
  readonly element: string;
  readonly attributes: Record<string, unknown>;
  readonly children: PlainNode[];
};
type PlainNode = PlainText | PlainElement;

const sameAttributes = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

/** Adds a node to a list, a text joining the text before it and runs with equal attributes joining. */
function pushNode(list: PlainNode[], node: PlainNode): void {
  if (!('text' in node)) {
    list.push(node);
    return;
  }
  if (node.text.length === 0) return;
  const tail = list.at(-1);
  const into = tail && 'text' in tail ? tail : null;
  if (!into) {
    list.push({ text: [] });
    return pushNode(list, node);
  }
  for (const run of node.text) {
    const end = into.text.at(-1);
    if (end && sameAttributes(end.attributes, run.attributes)) end.insert += run.insert;
    else into.text.push({ ...run });
  }
}

export const ownBy = (value: unknown, key: string): boolean =>
  isSuggestionMark(value) && value.author.key === key;

const plainText = (text: Y.XmlText): PlainText => ({
  text: deltaOf(text).map((op) => ({
    insert: typeof op.insert === 'string' ? op.insert : JSON.stringify(op.insert),
    attributes: { ...(op.attributes ?? {}) },
  })),
});

/** An element's attributes, a cell's span of one read as none: an editor writes one, a file's table leaves it out. */
function plainAttributes(element: Y.XmlElement): Record<string, unknown> {
  const attributes: Record<string, unknown> = { ...element.getAttributes() };
  if (element.nodeName === TABLE_CELL || element.nodeName === TABLE_HEADER)
    for (const name of ['rowspan', 'colspan'])
      if (attributes[name] === 1 || attributes[name] === null) delete attributes[name];
  return attributes;
}

function plainChildren(parent: Y.XmlFragment | Y.XmlElement): PlainNode[] {
  const out: PlainNode[] = [];
  for (const node of elementsOf(parent))
    pushNode(
      out,
      node instanceof Y.XmlText
        ? plainText(node)
        : {
            element: node.nodeName,
            attributes: plainAttributes(node),
            children: plainChildren(node),
          },
    );
  return out;
}

/** The fragment as it reads, printed so equal readings print equal. */
export const readingOf = (fragment: Y.XmlFragment): string =>
  JSON.stringify(canonical(plainChildren(fragment)));

/** Whether every mark carrying `key` in the fragment is well formed. */
export function ownMarksWellFormed(fragment: Y.XmlFragment | Y.XmlElement, key: string): boolean {
  for (const node of elementsOf(fragment)) {
    if (node instanceof Y.XmlText) {
      for (const op of deltaOf(node))
        for (const name of SUGGESTION_MARKS) {
          const value = op.attributes?.[name];
          if (ownBy(value, key) && !isWellFormedMark(value)) return false;
        }
      continue;
    }
    for (const name of [INSERTION_MARK, DELETION_MARK, PARAGRAPH_FORMAT_CHANGE]) {
      const value = node.getAttribute(name) as unknown;
      if (ownBy(value, key) && !isWellFormedMark(value)) return false;
    }
    const merge = node.getAttribute(CELL_MERGE) as unknown;
    if (ownBy(merge, key) && !isWellFormedCellMerge(merge)) return false;
    const split = node.getAttribute(CELL_SPLIT) as unknown;
    if (ownBy(split, key) && !isWellFormedCellSplit(split)) return false;
    if (!ownMarksWellFormed(node, key)) return false;
  }
  return true;
}
