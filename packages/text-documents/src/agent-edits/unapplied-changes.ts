// The changes a merge of text leaves out (docs/specs/027-repositories/native-files.md "A text document", both moved):
// every difference of the file from its base that is not text, one item each, named by its kind and, where it has
// one, the file's paragraph. Who saved the file and when, and its packaging, are never items. Pure.
import * as Y from 'yjs';
import { diffSequences, editsWithin } from '../compare/compare-diff';
import { stableKey } from '../compare/compare-tokens';
import { readLiveDocument } from '../live/live-read';
import {
  BOOKMARK,
  CONTENTS,
  EQUATION,
  FIELD,
  FOOTNOTE,
  PICTURE,
  SECTION_BREAK,
  TABLE,
} from '../live/live-names';
import { tabFragment } from '../live/live-root';
import { liveTabList } from '../live/live-tabs';
import { paragraphElementsOf } from '../live/live-tables';
import type { Block, Inline } from '../model/blocks';
import type { TextDocument, TextDocumentFormat } from '../model/text-document';
import {
  mergeUnitsOf,
  nodeKey,
  OBJECT_CHARACTER,
  pairParagraphs,
  sameUnit,
  type MergeUnit,
} from './merge-side';

export const UNAPPLIED_KINDS = [
  'formatting',
  'a table',
  'a picture',
  'an equation',
  'a field',
  'a note',
  'a bookmark',
  'a table of contents',
  'a section',
  'a header or footer',
  'page setup',
  'a watermark',
  'a comment',
  'a document tab',
  'document properties',
  'an element',
] as const;
export type UnappliedKind = (typeof UNAPPLIED_KINDS)[number];

/** A change not applied: its kind, and the file's paragraph where it has one. */
export type UnappliedChange = { readonly kind: UnappliedKind; readonly paragraph?: number };

/** The kind of a block or an object between words, by its live element's name. */
export function kindOfElement(name: string): UnappliedKind {
  switch (name) {
    case TABLE:
      return 'a table';
    case SECTION_BREAK:
      return 'a section';
    case CONTENTS:
      return 'a table of contents';
    case PICTURE:
      return 'a picture';
    case EQUATION:
      return 'an equation';
    case FIELD:
      return 'a field';
    case FOOTNOTE:
      return 'a note';
    case BOOKMARK:
      return 'a bookmark';
    default:
      return 'an element';
  }
}

/** A character of a paragraph: what it reads as, and what it carries (its formatting, or an object's whole). */
type Character = { readonly ch: string; readonly key: string; readonly object?: string };

function charactersOf(paragraph: Y.XmlElement): Character[] {
  return paragraph.toArray().flatMap((node): Character[] => {
    if (!(node instanceof Y.XmlText))
      return [
        {
          ch: OBJECT_CHARACTER,
          key: nodeKey(node),
          object: node instanceof Y.XmlElement ? node.nodeName : '',
        },
      ];
    return (node.toDelta() as { insert: unknown; attributes?: Record<string, unknown> }[]).flatMap(
      (op): Character[] => {
        const key = stableKey(op.attributes ?? {});
        return typeof op.insert === 'string'
          ? [...op.insert].flatMap((ch) => [...ch].map((c) => ({ ch: c, key })))
          : [{ ch: OBJECT_CHARACTER, key: stableKey(op.insert), object: '' }];
      },
    );
  });
}

/** Each unit's paragraph number in the file's reading order (a block's: its first paragraph's, or the next one's). */
function numbersOf(fragment: Y.XmlFragment, units: readonly MergeUnit[]): Map<MergeUnit, number> {
  const held = new Map<unknown, number>();
  for (const paragraph of paragraphElementsOf(fragment)) {
    let top: { parent: unknown } = paragraph;
    while (top.parent && top.parent !== fragment) top = top.parent as { parent: unknown };
    held.set(top, (held.get(top) ?? 0) + 1);
  }
  const numbers = new Map<MergeUnit, number>();
  let before = 0;
  for (const unit of units) {
    numbers.set(unit, before + 1);
    before += held.get(unit.element) ?? 0;
  }
  return numbers;
}

/** What a paired paragraph's file side changed besides its text. */
function pairChanges(base: Y.XmlElement, file: Y.XmlElement): UnappliedKind[] {
  const kinds: UnappliedKind[] = [];
  if (stableKey(base.getAttributes()) !== stableKey(file.getAttributes())) kinds.push('formatting');
  const a = charactersOf(base);
  const b = charactersOf(file);
  const ops = diffSequences(
    a,
    b,
    (x, y) => x.ch === y.ch,
    editsWithin(Math.max(a.length, b.length)),
  );
  let lastKey: string | null = null;
  for (const op of ops) {
    if (op.kind === 'same') {
      const [x, y] = [a[op.a]!, b[op.b]!];
      if (x.key !== y.key)
        kinds.push(y.object === undefined ? 'formatting' : kindOfElement(y.object));
      if (y.object === undefined) lastKey = y.key;
    } else if (op.kind === 'delete') {
      const x = a[op.a]!;
      if (x.object !== undefined) kinds.push(kindOfElement(x.object));
    } else {
      const y = b[op.b]!;
      if (y.object !== undefined) kinds.push(kindOfElement(y.object));
      // Inserted text takes the formatting of the text before it; text formatted otherwise is a change of its own.
      else if (lastKey !== null && y.key !== lastKey) kinds.push('formatting');
      else lastKey = y.key;
    }
  }
  return kinds;
}

/** What an added paragraph holds that the merge does not give it: its own text formatting, or objects. */
function addedChanges(file: Y.XmlElement, styleBefore: unknown): UnappliedKind[] {
  const kinds: UnappliedKind[] = [];
  const { style, ...rest } = file.getAttributes() as Record<string, unknown>;
  if (style !== styleBefore || Object.keys(rest).length > 0) kinds.push('formatting');
  for (const c of charactersOf(file))
    if (c.object !== undefined) kinds.push(kindOfElement(c.object));
    else if (c.key !== stableKey({})) kinds.push('formatting');
  return kinds;
}

/** The blocks of a changed stretch paired in order with the next of the same kind: one block changed, not two. */
function pairBlocks(a: readonly MergeUnit[], b: readonly MergeUnit[]): [number, number][] {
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

function bodyChanges(base: Y.XmlFragment, file: Y.XmlFragment): UnappliedChange[] {
  const a = mergeUnitsOf(base);
  const b = mergeUnitsOf(file);
  const numbers = numbersOf(file, b);
  const out: UnappliedChange[] = [];
  const add = (kinds: readonly UnappliedKind[], unit: MergeUnit | undefined) => {
    for (const kind of kinds) out.push(unit ? { kind, paragraph: numbers.get(unit)! } : { kind });
  };
  const styleBefore = (j: number): unknown => {
    for (let k = j - 1; k >= 0; k--) {
      const unit = b[k]!;
      if (unit.kind === 'paragraph') return unit.element.getAttribute('style');
    }
    return undefined;
  };
  const compare = (i: number, j: number) => {
    const [x, y] = [a[i]!, b[j]!];
    if (x.kind === 'paragraph' && y.kind === 'paragraph') add(pairChanges(x.element, y.element), y);
    else if (x.kind === 'block' && y.kind === 'block' && x.key !== y.key)
      add([kindOfElement(y.name)], y);
  };
  let removed: number[] = [];
  let added: number[] = [];
  const settle = () => {
    const pairs = [
      ...pairParagraphs(
        removed.map((i) => a[i]!),
        added.map((j) => b[j]!),
      ),
      ...pairBlocks(
        removed.map((i) => a[i]!),
        added.map((j) => b[j]!),
      ),
    ];
    const paired = new Set(pairs.map(([, j]) => added[j]!));
    const pairedBase = new Set(pairs.map(([i]) => removed[i]!));
    for (const [i, j] of pairs) compare(removed[i]!, added[j]!);
    for (const i of removed) {
      const unit = a[i]!;
      if (pairedBase.has(i)) continue;
      if (unit.kind === 'block') add([kindOfElement(unit.name)], undefined);
      // A removed paragraph's words go; its objects stay, not applied.
      else
        add(
          charactersOf(unit.element).flatMap((c) =>
            c.object === undefined ? [] : [kindOfElement(c.object)],
          ),
          undefined,
        );
    }
    for (const j of added)
      if (!paired.has(j)) {
        const unit = b[j]!;
        if (unit.kind === 'block') add([kindOfElement(unit.name)], unit);
        else add(addedChanges(unit.element, styleBefore(j)), unit);
      }
    removed = [];
    added = [];
  };
  for (const op of diffSequences(a, b, sameUnit, editsWithin(Math.max(a.length, b.length)))) {
    if (op.kind === 'same') {
      settle();
      compare(op.a, op.b);
    } else if (op.kind === 'delete') removed.push(op.a);
    else added.push(op.b);
  }
  settle();
  return out;
}

/** Every note's blocks, in reading order. */
const notesOf = (blocks: readonly Block[]): unknown[] =>
  blocks.flatMap((block): unknown[] =>
    block.type === 'paragraph'
      ? block.inlines.flatMap((i: Inline) => (i.type === 'note' ? [i.blocks] : []))
      : block.type === 'table'
        ? block.rows.flatMap((row) => row.cells.flatMap((cell) => notesOf(cell.blocks)))
        : [],
  );

const commentsKey = (document: TextDocument): string =>
  (document.comments ?? [])
    .map((t) =>
      stableKey({
        resolved: t.resolved,
        comments: t.comments.map((c) => ({ text: c.text, author: c.author.name })),
      }),
    )
    .sort()
    .join('\n');

const propertiesKey = ({ metadata: m }: TextDocument): string =>
  stableKey([m.title, m.subject, m.description, m.language]);

function documentChanges(base: TextDocument, file: TextDocument): UnappliedKind[] {
  const differs = (read: (d: TextDocument) => unknown) =>
    stableKey(read(base)) !== stableKey(read(file));
  const kinds: UnappliedKind[] = [];
  if (differs((d) => [d.styles, d.defaults, d.lists])) kinds.push('formatting');
  if (differs((d) => d.section.headers)) kinds.push('a header or footer');
  if (differs((d) => [{ ...d.section, headers: undefined }, d.pageless])) kinds.push('page setup');
  if (differs((d) => d.watermark)) kinds.push('a watermark');
  if (differs((d) => notesOf(d.body))) kinds.push('a note');
  if (commentsKey(base) !== commentsKey(file)) kinds.push('a comment');
  if (differs((d) => d.tabs)) kinds.push('a document tab');
  if (propertiesKey(base) !== propertiesKey(file)) kinds.push('document properties');
  return kinds;
}

/** Each change of `file` from `base` a merge of text does not apply, without repeats. */
export function unappliedChanges(
  base: Y.Doc,
  file: Y.Doc,
  format: TextDocumentFormat,
): UnappliedChange[] {
  const fragmentOf = (doc: Y.Doc) => tabFragment(doc, liveTabList(doc)[0]!.id);
  const items = [
    ...bodyChanges(fragmentOf(base), fragmentOf(file)),
    ...documentChanges(readLiveDocument(base, format), readLiveDocument(file, format)).map(
      (kind): UnappliedChange => ({ kind }),
    ),
  ];
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.kind}·${item.paragraph ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
