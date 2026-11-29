// A side of a text document's merge as the merge reads it (docs/specs/027-repositories/native-files.md "A text
// document", both moved): the first document tab's blocks in order, each paragraph by its text and every other block
// by what it holds. Every side is read from a live state, so a file and the tab are read by one reader.
import * as Y from 'yjs';
import { COMPARE_SIMILAR_PARAGRAPHS, likeness, stableKey } from '../compare/compare-tokens';
import { PARAGRAPH } from '../live/live-names';

/** An object between a paragraph's words (a picture, a field, a note), as one character no text holds. */
export const OBJECT_CHARACTER = '\uFFFC';

export type MergeUnit =
  | { readonly kind: 'paragraph'; readonly text: string; readonly element: Y.XmlElement }
  | {
      readonly kind: 'block';
      readonly name: string;
      /** What it holds in words, which a table's or a section's own settings do not change. */
      readonly text: string;
      /** All it is, settings and all. */
      readonly key: string;
      readonly element: Y.XmlElement;
    };

/** A run's text, an embed as one character. */
export const runText = (run: Y.XmlText): string =>
  (run.toDelta() as { insert?: unknown }[])
    .map((op) => (typeof op.insert === 'string' ? op.insert : OBJECT_CHARACTER))
    .join('');

/** A paragraph's text: its runs' text, each element between them as one character. */
export const paragraphText = (paragraph: Y.XmlElement): string =>
  paragraph
    .toArray()
    .map((node) => (node instanceof Y.XmlText ? runText(node) : OBJECT_CHARACTER))
    .join('');

/** A node's whole content as text: its name, attributes and children, runs with their formatting. */
export function nodeKey(node: Y.XmlElement | Y.XmlText | Y.XmlHook): string {
  if (node instanceof Y.XmlText) return stableKey(node.toDelta());
  if (!(node instanceof Y.XmlElement)) return '';
  return stableKey([node.nodeName, node.getAttributes(), node.toArray().map(nodeKey)]);
}

/** A block's words, its paragraphs' text in order. */
function wordsOf(node: Y.XmlElement): string {
  if (node.nodeName === PARAGRAPH) return paragraphText(node);
  return node
    .toArray()
    .map((child) => (child instanceof Y.XmlElement ? wordsOf(child) : ''))
    .join('\n');
}

/** The fragment's blocks as the merge reads them. */
export function mergeUnitsOf(fragment: Y.XmlFragment): MergeUnit[] {
  return fragment.toArray().flatMap((node): MergeUnit[] => {
    if (!(node instanceof Y.XmlElement)) return [];
    if (node.nodeName === PARAGRAPH)
      return [{ kind: 'paragraph', text: paragraphText(node), element: node }];
    return [
      {
        kind: 'block',
        name: node.nodeName,
        text: wordsOf(node),
        key: nodeKey(node),
        element: node,
      },
    ];
  });
}

/** Whether two units read alike: a paragraph by its text, a block by its name and words. */
export const sameUnit = (a: MergeUnit, b: MergeUnit): boolean =>
  a.kind === 'paragraph'
    ? b.kind === 'paragraph' && a.text === b.text
    : b.kind === 'block' && a.name === b.name && a.text === b.text;

const WORDS = /\p{L}[\p{L}\p{N}'’]*|\p{N}+/gu;
const wordSet = (text: string): ReadonlySet<string> => new Set(text.match(WORDS) ?? []);

/**
 * The paragraphs of a changed stretch paired in order as one paragraph changed: each with its like when both sides
 * hold as many, else where their words are at least `COMPARE_SIMILAR_PARAGRAPHS` alike: `[i, j]` into `a` and `b`.
 * Blocks are never paired.
 */
export function pairParagraphs(
  a: readonly MergeUnit[],
  b: readonly MergeUnit[],
): [number, number][] {
  const indexes = (units: readonly MergeUnit[]) =>
    units.flatMap((u, i) => (u.kind === 'paragraph' ? [i] : []));
  const [pa, pb] = [indexes(a), indexes(b)];
  if (pa.length === pb.length) return pa.map((i, k) => [i, pb[k]!]);
  const pairs: [number, number][] = [];
  let from = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    if (x.kind !== 'paragraph') continue;
    const words = wordSet(x.text);
    for (let j = from; j < b.length; j++) {
      const y = b[j]!;
      if (
        y.kind === 'paragraph' &&
        likeness(words, wordSet(y.text)) >= COMPARE_SIMILAR_PARAGRAPHS
      ) {
        pairs.push([i, j]);
        from = j + 1;
        break;
      }
    }
  }
  return pairs;
}
