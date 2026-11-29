// A side of a text document's merge as the merge reads it (docs/specs/027-repositories/native-files.md "A text
// document", both moved): the first document tab's blocks in order, each paragraph by its text and every other block
// by what it holds. Every side is read from a live state, so a file and the tab are read by one reader.
import * as Y from 'yjs';
import { diffSequences, editsWithin } from '../compare/compare-diff';
import { COMPARE_SIMILAR_PARAGRAPHS, likeness } from '../compare/compare-tokens';
import { KEPT_BLOCK, KEPT_INLINE, PARAGRAPH } from '../live/live-names';

/** An object between a paragraph's words (a picture, a field, a note), as one character no text holds. */
export const OBJECT_CHARACTER = '\uFFFC';

export type MergeUnit =
  | { readonly kind: 'paragraph'; readonly text: string; readonly element: Y.XmlElement }
  | {
      readonly kind: 'block';
      readonly name: string;
      /** What it holds in words, which a table's or a section's own settings do not change. */
      readonly text: string;
      readonly element: Y.XmlElement;
    };

/** What pairing reads of a unit: its kind, its text and a block's name. */
export type PairUnit =
  | { readonly kind: 'paragraph'; readonly text: string }
  | { readonly kind: 'block'; readonly name: string; readonly text: string };

/** A run's text, an embed as one character. */
const runText = (run: Y.XmlText): string =>
  (run.toDelta() as { insert?: unknown }[])
    .map((op) => (typeof op.insert === 'string' ? op.insert : OBJECT_CHARACTER))
    .join('');

/** A child's text: a run's own, an object as one character, and what the model keeps as it came as nothing. */
export const childText = (node: Y.XmlElement | Y.XmlText | Y.XmlHook): string =>
  node instanceof Y.XmlText
    ? runText(node)
    : node instanceof Y.XmlElement && node.nodeName === KEPT_INLINE
      ? ''
      : OBJECT_CHARACTER;

/** A paragraph's text: its runs' text, each object between them as one character. */
export const paragraphText = (paragraph: Y.XmlElement): string =>
  paragraph.toArray().map(childText).join('');

/** A block's words, its paragraphs' text in order. */
export function wordsOf(node: Y.XmlElement): string {
  if (node.nodeName === PARAGRAPH) return paragraphText(node);
  return node
    .toArray()
    .map((child) => (child instanceof Y.XmlElement ? wordsOf(child) : ''))
    .join('\n');
}

/** The fragment's blocks as the merge reads them. */
export function mergeUnitsOf(fragment: Y.XmlFragment): MergeUnit[] {
  return fragment.toArray().flatMap((node): MergeUnit[] => {
    // What the model keeps as it came (an office app's own markers) is never merged, nor compared.
    if (!(node instanceof Y.XmlElement) || node.nodeName === KEPT_BLOCK) return [];
    if (node.nodeName === PARAGRAPH)
      return [{ kind: 'paragraph', text: paragraphText(node), element: node }];
    return [
      {
        kind: 'block',
        name: node.nodeName,
        text: wordsOf(node),
        element: node,
      },
    ];
  });
}

/** Whether two units read alike: a paragraph by its text, a block by its name and words. */
export const sameUnit = (a: PairUnit, b: PairUnit): boolean =>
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
export function pairParagraphs(a: readonly PairUnit[], b: readonly PairUnit[]): [number, number][] {
  const indexes = (units: readonly PairUnit[]) =>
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

/**
 * Which of a side's units each base unit still is: equal units in order, then the paragraphs of each changed stretch
 * paired as `pairParagraphs` pairs them; base index → side index.
 */
export function pairWithBase(
  base: readonly PairUnit[],
  side: readonly PairUnit[],
): Map<number, number> {
  const pairs = new Map<number, number>();
  let removed: number[] = [];
  let added: number[] = [];
  const settle = () => {
    const [a, b] = [removed.map((k) => base[k]!), added.map((k) => side[k]!)];
    for (const [i, j] of [...pairParagraphs(a, b), ...pairBlocks(a, b)])
      pairs.set(removed[i]!, added[j]!);
    removed = [];
    added = [];
  };
  for (const op of diffSequences(
    base,
    side,
    sameUnit,
    editsWithin(Math.max(base.length, side.length)),
  )) {
    if (op.kind === 'same') {
      settle();
      pairs.set(op.a, op.b);
    } else if (op.kind === 'delete') removed.push(op.a);
    else added.push(op.b);
  }
  settle();
  return pairs;
}

/** The blocks of a changed stretch paired in order with the next of the same kind: one block changed, not two. */
export function pairBlocks(a: readonly PairUnit[], b: readonly PairUnit[]): [number, number][] {
  const pairs: [number, number][] = [];
  let from = 0;
  a.forEach((x, i) => {
    if (x.kind !== 'block') return;
    const j = b.findIndex((y, k) => k >= from && y.kind === 'block' && y.name === x.name);
    if (j < 0) return;
    pairs.push([i, j]);
    from = j + 1;
  });
  return pairs;
}
