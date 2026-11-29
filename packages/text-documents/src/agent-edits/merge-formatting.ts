// Formatting merged one property at a time (docs/specs/027-repositories/native-files.md "A text document", both
// moved: Formatting): in every paragraph the base, the tab and the file all still hold, a paragraph's style, list place
// and each of its own formatting's properties, then each character's marks. A property only the file changed is
// taken, carried into the tab's names; one both changed differently stays the tab's, a conflict.
import * as Y from 'yjs';
import { diffSequences, editsWithin } from '../compare/compare-diff';
import { stableKey } from '../compare/compare-tokens';
import { KEPT_INLINE, RUN_KEPT_MARK, SUGGESTION_MARKS } from '../live/live-names';
import { PARAGRAPH_FORMATTING, withoutOwnKept, type FormatCarrier } from './format-carrier';
import { normalAttributes, type SideNames } from './merge-normal';
import { OBJECT_CHARACTER } from './merge-side';
import { formatParagraphText } from './paragraph-text';

/** What one property's three values make: the tab's kept, the file's taken, or both changed differently. */
export type PropertyMerge = 'keep' | 'take' | 'conflict';

/** Three-way of one property's meaning (each a `stableKey`). */
export function mergeProperty(base: string, ours: string, file: string): PropertyMerge {
  if (file === base || ours === file) return 'keep';
  return ours === base ? 'take' : 'conflict';
}

/** A paragraph of one side, with what that side's ids mean. */
export type SideParagraph = { readonly element: Y.XmlElement; readonly names: SideNames };

/** The paragraphs one base paragraph still is on each side. */
export type FormattingTriple = {
  readonly base: SideParagraph;
  readonly ours: SideParagraph;
  readonly file: SideParagraph;
};

const NONE = stableKey(null);

/** A paragraph's formatting by property path (`style`, `list`, `props.<k>`, `text.<k>`), each as it means. */
export function paragraphFormattingOf(p: SideParagraph): Map<string, string> {
  const picked: Record<string, unknown> = {};
  for (const key of PARAGRAPH_FORMATTING) picked[key] = p.element.getAttribute(key) as unknown;
  const meant = normalAttributes(picked, p.names);
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(meant))
    if ((key === 'props' || key === 'text') && value && typeof value === 'object')
      for (const [k, v] of Object.entries(value)) out.set(`${key}.${k}`, stableKey(v));
    else out.set(key, stableKey(value));
  return out;
}

/** The marks a character carries that are formatting: suggestions and what the file kept left out. */
const isFormattingMark = (mark: string) =>
  mark !== RUN_KEPT_MARK && !(SUGGESTION_MARKS as readonly string[]).includes(mark);

/** A paragraph's characters by code point: each with its run's attributes; an object with none. */
type Character = { readonly ch: string; readonly attributes: Record<string, unknown> | null };

function charactersOf(paragraph: Y.XmlElement): Character[] {
  return paragraph.toArray().flatMap((node): Character[] => {
    if (node instanceof Y.XmlElement && node.nodeName === KEPT_INLINE) return [];
    if (!(node instanceof Y.XmlText)) return [{ ch: OBJECT_CHARACTER, attributes: null }];
    return (node.toDelta() as { insert: unknown; attributes?: Record<string, unknown> }[]).flatMap(
      (op): Character[] =>
        typeof op.insert === 'string'
          ? [...op.insert].map((ch) => ({ ch, attributes: op.attributes ?? {} }))
          : [{ ch: OBJECT_CHARACTER, attributes: null }],
    );
  });
}

/** Each code point's run attributes, as a paragraph's text reads (an object: null). */
export const characterAttributesOf = (
  paragraph: Y.XmlElement,
): (Record<string, unknown> | null)[] => charactersOf(paragraph).map((c) => c.attributes);

/** Base character index → the side's, for characters both hold. */
function alignedCharacters(a: readonly Character[], b: readonly Character[]): Map<number, number> {
  const pairs = new Map<number, number>();
  for (const op of diffSequences(
    a,
    b,
    (x, y) => x.ch === y.ch,
    editsWithin(Math.max(a.length, b.length)),
  ))
    if (op.kind === 'same') pairs.set(op.a, op.b);
  return pairs;
}

const markMeaning = (attributes: Record<string, unknown>, mark: string, names: SideNames) =>
  attributes[mark] === undefined
    ? NONE
    : stableKey(normalAttributes({ [mark]: attributes[mark] }, names)[mark] ?? null);

/** What a merge of one paragraph's formatting did. */
export type FormattingMerged = { readonly changed: boolean; readonly conflict: boolean };

/** The paragraph's own formatting merged, property by property, into the tab's paragraph. */
function mergeParagraphFormatting(t: FormattingTriple, carrier: FormatCarrier): FormattingMerged {
  const [base, ours, file] = [t.base, t.ours, t.file].map(paragraphFormattingOf) as [
    Map<string, string>,
    Map<string, string>,
    Map<string, string>,
  ];
  let changed = false;
  let conflict = false;
  for (const path of new Set([...base.keys(), ...ours.keys(), ...file.keys()])) {
    const merged = mergeProperty(
      base.get(path) ?? NONE,
      ours.get(path) ?? NONE,
      file.get(path) ?? NONE,
    );
    if (merged === 'conflict') conflict = true;
    if (merged !== 'take') continue;
    changed = true;
    const [key, inner] = path.split('.') as [string, string | undefined];
    const element = t.ours.element;
    if (inner === undefined) {
      const value = file.has(path)
        ? carrier.paragraphValue(key, t.file.element.getAttribute(key))
        : undefined;
      if (value === undefined) element.removeAttribute(key);
      else element.setAttribute(key, value as string);
      continue;
    }
    const held = { ...((element.getAttribute(key) as Record<string, unknown> | undefined) ?? {}) };
    const fileValue = (withoutOwnKept(t.file.element.getAttribute(key)) ?? {}) as Record<
      string,
      unknown
    >;
    if (file.has(path) && fileValue[inner] !== undefined) held[inner] = fileValue[inner];
    else delete held[inner];
    if (Object.keys(held).length === 0) element.removeAttribute(key);
    else element.setAttribute(key, held as unknown as string);
  }
  return { changed, conflict };
}

/** UTF-16 offsets of each character, and the end. */
function offsetsOf(characters: readonly Character[]): number[] {
  const offsets = [0];
  for (const c of characters) offsets.push(offsets.at(-1)! + c.ch.length);
  return offsets;
}

/** The characters' marks merged, mark by mark, into the tab's paragraph. */
function mergeCharacterFormatting(t: FormattingTriple, carrier: FormatCarrier): FormattingMerged {
  const [base, ours, file] = [t.base, t.ours, t.file].map((p) => charactersOf(p.element)) as [
    Character[],
    Character[],
    Character[],
  ];
  const toOurs = alignedCharacters(base, ours);
  const toFile = alignedCharacters(base, file);
  // Per character of the tab's, the marks to set (null removes one).
  const changes = new Map<number, Record<string, unknown>>();
  let conflict = false;
  base.forEach((b, i) => {
    const [o, f] = [toOurs.get(i), toFile.get(i)];
    if (o === undefined || f === undefined || !b.attributes) return;
    const [oa, fa] = [ours[o]!.attributes, file[f]!.attributes];
    if (!oa || !fa) return;
    const set: Record<string, unknown> = {};
    for (const mark of new Set([
      ...Object.keys(b.attributes),
      ...Object.keys(oa),
      ...Object.keys(fa),
    ])) {
      if (!isFormattingMark(mark)) continue;
      const merged = mergeProperty(
        markMeaning(b.attributes, mark, t.base.names),
        markMeaning(oa, mark, t.ours.names),
        markMeaning(fa, mark, t.file.names),
      );
      if (merged === 'conflict') conflict = true;
      else if (merged === 'take')
        set[mark] =
          fa[mark] === undefined
            ? null
            : (carrier.runAttributes({ [mark]: fa[mark] })[mark] ?? null);
    }
    if (Object.keys(set).length > 0) changes.set(o, set);
  });
  const at = offsetsOf(ours);
  const indexes = [...changes.keys()].sort((x, y) => x - y);
  for (let k = 0; k < indexes.length;) {
    const start = indexes[k]!;
    const key = stableKey(changes.get(start));
    let end = start;
    while (indexes[k + 1] === end + 1 && stableKey(changes.get(end + 1)) === key)
      end = indexes[++k]!;
    k++;
    formatParagraphText(t.ours.element, at[start]!, at[end + 1]!, changes.get(start)!);
  }
  return { changed: changes.size > 0, conflict };
}

/** One paragraph's formatting merged: its own, then its characters'. */
export function mergeFormatting(t: FormattingTriple, carrier: FormatCarrier): FormattingMerged {
  const own = mergeParagraphFormatting(t, carrier);
  const characters = mergeCharacterFormatting(t, carrier);
  return {
    changed: own.changed || characters.changed,
    conflict: own.conflict || characters.conflict,
  };
}

/** Whether the file formatted a paragraph otherwise than the base, in itself or in characters both hold. */
export function formattedOtherwise(base: SideParagraph, file: SideParagraph): boolean {
  const own = (p: SideParagraph) => stableKey(Object.fromEntries(paragraphFormattingOf(p)));
  if (own(base) !== own(file)) return true;
  const [a, b] = [charactersOf(base.element), charactersOf(file.element)];
  for (const [i, j] of alignedCharacters(a, b)) {
    const [x, y] = [a[i]!.attributes, b[j]!.attributes];
    if (!x || !y) continue;
    for (const mark of new Set([...Object.keys(x), ...Object.keys(y)]))
      if (
        isFormattingMark(mark) &&
        markMeaning(x, mark, base.names) !== markMeaning(y, mark, file.names)
      )
        return true;
  }
  return false;
}
