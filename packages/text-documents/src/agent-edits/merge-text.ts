// The text pass of a text document file's merge (docs/specs/027-repositories/native-files.md "A text document", both
// moved): by paragraph, then by character inside a paragraph both changed. What only the file changed is taken, the
// text and paragraphs it added carrying the file's formatting; a stretch both changed differently keeps LiveDoc's text
// and is noted with the file's. Objects are never written: they are among the file's other changes.
import * as Y from 'yjs';
import { diffSequences, editsWithin } from '../compare/compare-diff';
import { stableKey } from '../compare/compare-tokens';
import { PARAGRAPH } from '../live/live-names';
import type { FormatCarrier } from './format-carrier';
import { characterAttributesOf } from './merge-formatting';
import type { MergeNote } from './merge-notes';
import { mergeSequences, type MergeChunk } from './merge-sequences';
import { OBJECT_CHARACTER, pairParagraphs, type MergeUnit } from './merge-side';
import { replaceParagraphText, type TextPiece } from './paragraph-text';

/** A code point's run attributes in the file; null for an object. */
type Marks = readonly (Readonly<Record<string, unknown>> | null)[];

/**
 * A stretch of a text replaced: `[from, to)` in UTF-16 and the text that takes its place, with the file's attributes of
 * each of its code points.
 */
type TextEdit = {
  readonly from: number;
  readonly to: number;
  readonly text: string;
  readonly marks: Marks;
};

const holdsObject = (text: string) => text.includes(OBJECT_CHARACTER);

/** UTF-16 offsets of each code point of `points`, and the end. */
function offsetsOf(points: readonly string[]): number[] {
  const offsets = [0];
  for (const p of points) offsets.push(offsets.at(-1)! + p.length);
  return offsets;
}

/** The edits that read `from` as `to`, by code point; a stretch touching an object is left out. */
function textEdits(from: string, to: string, marks: Marks): TextEdit[] {
  const [a, b] = [[...from], [...to]];
  const at = offsetsOf(a);
  const edits: TextEdit[] = [];
  let open: { from: number; to: number; text: string; marks: Marks[number][] } | null = null;
  let position = 0;
  const close = () => {
    if (open && !holdsObject(from.slice(open.from, open.to)) && !holdsObject(open.text))
      edits.push(open);
    open = null;
  };
  for (const op of diffSequences(
    a,
    b,
    (x, y) => x === y,
    editsWithin(Math.max(a.length, b.length)),
  )) {
    if (op.kind === 'same') {
      close();
      position = at[op.a + 1]!;
      continue;
    }
    open ??= { from: position, to: position, text: '', marks: [] };
    if (op.kind === 'delete') {
      open.to = at[op.a + 1]!;
      position = open.to;
    } else {
      open.text += b[op.b]!;
      open.marks.push(marks[op.b] ?? null);
    }
  }
  close();
  return edits;
}

/** A paragraph both sides changed, merged by character; null when a stretch of it conflicts. */
function characterEdits(
  base: string,
  ours: string,
  theirs: string,
  marks: Marks,
): TextEdit[] | null {
  const [b, o, t] = [[...base], [...ours], [...theirs]];
  const at = offsetsOf(o);
  const edits: TextEdit[] = [];
  for (const chunk of mergeSequences(b, o, t, (x, y) => x === y)) {
    if (chunk.kind === 'conflict') return null;
    if (chunk.kind !== 'theirs') continue;
    const was = b.slice(chunk.base.from, chunk.base.to).join('');
    const text = t.slice(chunk.theirs.from, chunk.theirs.to).join('');
    if (holdsObject(was) || holdsObject(text)) continue;
    edits.push({
      from: at[chunk.ours.from]!,
      to: at[chunk.ours.to]!,
      text,
      marks: marks.slice(chunk.theirs.from, chunk.theirs.to),
    });
  }
  return edits;
}

/** Text as pieces of equal carried formatting; objects left out. */
function piecesOf(points: readonly string[], marks: Marks, carrier: FormatCarrier): TextPiece[] {
  const pieces: { text: string; attributes: Record<string, unknown>; key: string }[] = [];
  points.forEach((point, k) => {
    if (point === OBJECT_CHARACTER) return;
    const attributes = carrier.runAttributes(marks[k] ?? {});
    const key = stableKey(attributes);
    const last = pieces.at(-1);
    if (last?.key === key) last.text += point;
    else pieces.push({ text: point, attributes, key });
  });
  return pieces.map(({ text, attributes }) => ({ text, attributes }));
}

export type TextPass = {
  readonly fragment: Y.XmlFragment;
  readonly base: readonly MergeUnit[];
  readonly ours: readonly MergeUnit[];
  readonly theirs: readonly MergeUnit[];
  readonly carrier: FormatCarrier;
  readonly touched: Set<Y.XmlElement>;
  readonly notes: MergeNote[];
  removed: number;
};

function applyEdits(p: TextPass, paragraph: Y.XmlElement, edits: readonly TextEdit[]): void {
  for (const edit of [...edits].reverse())
    replaceParagraphText(
      paragraph,
      edit.from,
      edit.to,
      piecesOf([...edit.text], edit.marks, p.carrier),
    );
}

/** A paired unit's text: pairs are paragraphs. */
const textOf = (unit: MergeUnit): string => (unit.kind === 'paragraph' ? unit.text : '');

const withoutObjects = (text: string) => text.split(OBJECT_CHARACTER).join('');

/** The paragraph before `index` among the fragment's children, if any. */
function paragraphBefore(fragment: Y.XmlFragment, index: number): Y.XmlElement | null {
  const children = fragment.toArray();
  for (let i = index - 1; i >= 0; i--) {
    const node = children[i];
    if (node instanceof Y.XmlElement && node.nodeName === PARAGRAPH) return node;
  }
  return null;
}

/**
 * A paragraph only the file holds, after `after` (first when null), carrying the file's formatting; in the style of
 * the paragraph before it when the file's style does not carry.
 */
function addParagraph(
  p: TextPass,
  after: Y.XmlElement | null,
  unit: MergeUnit & { kind: 'paragraph' },
): Y.XmlElement {
  const index = after ? p.fragment.toArray().indexOf(after) + 1 : 0;
  const element = new Y.XmlElement(PARAGRAPH);
  const attributes = p.carrier.paragraphAttributes(unit.element.getAttributes());
  const style =
    attributes.style ??
    paragraphBefore(p.fragment, index)?.getAttribute('style') ??
    unit.element.getAttribute('style');
  p.fragment.insert(index, [element]);
  for (const [key, value] of Object.entries({ ...attributes, style }))
    if (value !== undefined) element.setAttribute(key, value as string);
  const pieces = piecesOf([...unit.text], characterAttributesOf(unit.element), p.carrier);
  if (pieces.length > 0) {
    const run = new Y.XmlText();
    element.insert(0, [run]);
    let at = 0;
    for (const piece of pieces) {
      run.insert(at, piece.text, { ...piece.attributes });
      at += piece.text.length;
    }
  }
  p.touched.add(element);
  return element;
}

/** A stretch only the file changed: its paragraphs' text changes, removals and additions applied. */
export function takeTheirs(p: TextPass, chunk: MergeChunk): void {
  const base = p.base.slice(chunk.base.from, chunk.base.to);
  const ours = p.ours.slice(chunk.ours.from, chunk.ours.to);
  const theirs = p.theirs.slice(chunk.theirs.from, chunk.theirs.to);
  const pairs = pairParagraphs(base, theirs);
  const pairedOf = new Map(pairs.map(([i, j]) => [j, i]));
  const pairedBase = new Set(pairs.map(([i]) => i));
  let after: Y.XmlElement | null = p.ours[chunk.ours.from - 1]?.element ?? null;
  for (let j = 0; j < theirs.length; j++) {
    const unit = theirs[j]!;
    const i = pairedOf.get(j);
    if (i !== undefined) {
      // Ours reads as the base here, unit for unit.
      const element = ours[i]!.element;
      const edits = textEdits(textOf(base[i]!), textOf(unit), characterAttributesOf(unit.element));
      if (edits.length > 0) {
        applyEdits(p, element, edits);
        p.touched.add(element);
      }
      after = element;
    } else if (unit.kind === 'paragraph') after = addParagraph(p, after, unit);
  }
  base.forEach((unit, i) => {
    if (pairedBase.has(i) || unit.kind !== 'paragraph') return;
    const element = ours[i]!.element;
    if (holdsObject(unit.text)) {
      // Its objects stay (listed as not applied); its words go.
      applyEdits(p, element, textEdits(unit.text, unit.text.replace(/[^\uFFFC]/gu, ''), []));
      p.touched.add(element);
    } else {
      p.fragment.delete(p.fragment.toArray().indexOf(element), 1);
      p.touched.delete(element);
      p.removed++;
    }
  });
}

/** A stretch both changed: merged by character when it is one paragraph each side, else LiveDoc's kept and noted. */
export function settleConflict(p: TextPass, chunk: MergeChunk, baseless: boolean): void {
  const base = p.base.slice(chunk.base.from, chunk.base.to);
  const ours = p.ours.slice(chunk.ours.from, chunk.ours.to);
  const theirs = p.theirs.slice(chunk.theirs.from, chunk.theirs.to);
  const one = (units: readonly MergeUnit[]) =>
    units.length === 1 && units[0]!.kind === 'paragraph' ? units[0]! : null;
  const [b, o, t] = [one(base), one(ours), one(theirs)];
  if (!baseless && b && o && t) {
    const edits = characterEdits(b.text, o.text, t.text, characterAttributesOf(t.element));
    if (edits) {
      if (edits.length > 0) {
        applyEdits(p, o.element, edits);
        p.touched.add(o.element);
      }
      return;
    }
  }
  const words = theirs.flatMap((u) => (u.kind === 'paragraph' ? [withoutObjects(u.text)] : []));
  const text = words.length > 0 ? words.join('\n') : 'removed';
  const own = ours.find((u) => u.kind === 'paragraph');
  const index = own
    ? null
    : chunk.ours.from > 0
      ? p.fragment.toArray().indexOf(p.ours[chunk.ours.from - 1]!.element) + 1
      : 0;
  const element =
    own?.element ??
    paragraphBefore(p.fragment, index!) ??
    (p.fragment.toArray().find((n) => n instanceof Y.XmlElement && n.nodeName === PARAGRAPH) as
      Y.XmlElement | undefined) ??
    null;
  p.notes.push({ element, text, kind: 'text' });
}
