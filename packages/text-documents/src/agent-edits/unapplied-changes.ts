// The changes a merge of text leaves out (docs/specs/027-repositories/native-files.md "A text document", both moved):
// every difference of the file from its base that is not text, one item each, named by its kind and, where it has
// one, the file's paragraph; each side read as it means (merge-normal.ts), so a file saved again in an office app,
// unchanged, lists nothing. Who saved it and when, its packaging and what the model keeps as it came are never items.
// Pure.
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
  KEPT_INLINE,
  PICTURE,
  SECTION_BREAK,
  TABLE,
} from '../live/live-names';
import { tabFragment } from '../live/live-root';
import { liveTabList } from '../live/live-tabs';
import { paragraphElementsOf } from '../live/live-tables';
import type { TextDocumentFormat } from '../model/text-document';
import { normalAttributes, normalKey, sideNamesOf, unsaidOf, type SideNames } from './merge-normal';
import {
  mergeUnitsOf,
  OBJECT_CHARACTER,
  pairParagraphs,
  sameUnit,
  type MergeUnit,
} from './merge-side';
import { documentChanges } from './unapplied-document';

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

function charactersOf(paragraph: Y.XmlElement, names: SideNames): Character[] {
  return paragraph.toArray().flatMap((node): Character[] => {
    if (node instanceof Y.XmlElement && node.nodeName === KEPT_INLINE) return [];
    if (!(node instanceof Y.XmlText))
      return [
        {
          ch: OBJECT_CHARACTER,
          key: normalKey(node, names),
          object: node instanceof Y.XmlElement ? node.nodeName : '',
        },
      ];
    return (node.toDelta() as { insert: unknown; attributes?: Record<string, unknown> }[]).flatMap(
      (op): Character[] => {
        const key = stableKey(normalAttributes(op.attributes ?? {}, names));
        return typeof op.insert === 'string'
          ? [...op.insert].flatMap((ch) => [...ch].map((c) => ({ ch: c, key })))
          : [{ ch: OBJECT_CHARACTER, key: stableKey(op.insert), object: '' }];
      },
    );
  });
}

/** Each unit's paragraph number in the file's reading order (a block's: its first paragraph's, or the next one's). */
export function numbersOf(
  fragment: Y.XmlFragment,
  units: readonly MergeUnit[],
): Map<MergeUnit, number> {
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

/** A paragraph of one side, with what that side's ids mean. */
type Paired = { readonly element: Y.XmlElement; readonly names: SideNames };

/** What a paired paragraph's file side changed besides its text. */
function pairChanges(base: Paired, file: Paired): UnappliedKind[] {
  const kinds: UnappliedKind[] = [];
  const meaning = (p: Paired) => stableKey(normalAttributes(p.element.getAttributes(), p.names));
  if (meaning(base) !== meaning(file)) kinds.push('formatting');
  const a = charactersOf(base.element, base.names);
  const b = charactersOf(file.element, file.names);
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
function addedChanges(file: Y.XmlElement, names: SideNames, styleBefore: unknown): UnappliedKind[] {
  const kinds: UnappliedKind[] = [];
  const { style, ...rest } = normalAttributes(file.getAttributes(), names);
  if (style !== styleBefore || Object.keys(rest).length > 0) kinds.push('formatting');
  for (const c of charactersOf(file, names))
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

type BodySide = { readonly fragment: Y.XmlFragment; readonly names: SideNames };

function bodyChanges(base: BodySide, file: BodySide): UnappliedChange[] {
  const a = mergeUnitsOf(base.fragment);
  const b = mergeUnitsOf(file.fragment);
  const numbers = numbersOf(file.fragment, b);
  const out: UnappliedChange[] = [];
  const add = (kinds: readonly UnappliedKind[], unit: MergeUnit | undefined) => {
    for (const kind of kinds) out.push(unit ? { kind, paragraph: numbers.get(unit)! } : { kind });
  };
  const styleBefore = (j: number): unknown => {
    for (let k = j - 1; k >= 0; k--) {
      const unit = b[k]!;
      if (unit.kind === 'paragraph')
        return normalAttributes(unit.element.getAttributes(), file.names).style;
    }
    return undefined;
  };
  const compare = (i: number, j: number) => {
    const [x, y] = [a[i]!, b[j]!];
    if (x.kind === 'paragraph' && y.kind === 'paragraph')
      add(
        pairChanges(
          { element: x.element, names: base.names },
          { element: y.element, names: file.names },
        ),
        y,
      );
    else if (
      x.kind === 'block' &&
      y.kind === 'block' &&
      normalKey(x.element, base.names, unsaidOf(x.element, y.element)) !==
        normalKey(y.element, file.names, unsaidOf(x.element, y.element))
    )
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
          charactersOf(unit.element, base.names).flatMap((c) =>
            c.object === undefined ? [] : [kindOfElement(c.object)],
          ),
          undefined,
        );
    }
    for (const j of added)
      if (!paired.has(j)) {
        const unit = b[j]!;
        if (unit.kind === 'block') add([kindOfElement(unit.name)], unit);
        else add(addedChanges(unit.element, file.names, styleBefore(j)), unit);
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

/**
 * Each change of `file` from `base` a merge does not apply, without repeats; formatting only when asked (a merge with
 * a base merges it).
 */
export function unappliedChanges(
  base: Y.Doc,
  file: Y.Doc,
  format: TextDocumentFormat,
  { formatting = true }: { readonly formatting?: boolean } = {},
): UnappliedChange[] {
  const [was, now] = [readLiveDocument(base, format), readLiveDocument(file, format)];
  const sideOf = (doc: Y.Doc, document: typeof was): BodySide => ({
    fragment: tabFragment(doc, liveTabList(doc)[0]!.id),
    names: sideNamesOf(document),
  });
  const items = [
    ...bodyChanges(sideOf(base, was), sideOf(file, now)),
    ...documentChanges(was, now).map((kind): UnappliedChange => ({ kind })),
  ];
  const seen = new Set<string>();
  return items.filter((item) => {
    if (!formatting && item.kind === 'formatting') return false;
    const key = `${item.kind}·${item.paragraph ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
