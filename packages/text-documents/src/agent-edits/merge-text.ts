// The text pass of a container's merge (docs/specs/027-repositories/native-files.md "A text document", both moved): by
// unit, then by character inside a paragraph both changed. What only the file changed is taken: its words, the objects
// in its lines, its paragraphs and tables added or removed, each carrying the file's formatting. A stretch both changed
// differently keeps LiveDoc's and is noted with the file's words; an object or table LiveDoc changed that the file
// removed stays, noted "removed". A footnote's mark is never written: notes are among the file's other changes.
import * as Y from 'yjs';
import { diffSequences, editsWithin } from '../compare/compare-diff';
import { normalKey } from './merge-normal';
import { stableKey } from '../compare/compare-tokens';
import { PARAGRAPH, TABLE } from '../live/live-names';
import {
  firstParagraphOf,
  leaveOver,
  sameBlock,
  touchAll,
  type Container,
  type MergeContext,
} from './merge-container';
import { charactersOf, type Character } from './merge-formatting';
import { isWritableObject, objectChanged } from './merge-objects';
import { mergeSequences, type MergeChunk } from './merge-sequences';
import { OBJECT_CHARACTER, pairBlocks, pairParagraphs, type MergeUnit } from './merge-side';
import { replaceParagraphText, type ObjectPiece, type TextPiece } from './paragraph-text';
import { kindOfElement } from './unapplied-changes';

export type TextPass = {
  readonly container: Container;
  readonly base: readonly MergeUnit[];
  readonly ours: readonly MergeUnit[];
  readonly theirs: readonly MergeUnit[];
  readonly ctx: MergeContext;
};

/** Two characters alike: the same text, or objects of one kind. */
const sameCharacter = (x: Character, y: Character) =>
  x.ch === y.ch && x.node?.nodeName === y.node?.nodeName;

/** A stretch of the tab's paragraph replaced: its characters `[from, to)` by index, and the file's that take its place. */
type Edit = { readonly from: number; readonly to: number; readonly inserted: readonly Character[] };

/** The edits that read `a` as `b`, by character, `a`'s indexes. */
function editsBetween(a: readonly Character[], b: readonly Character[]): Edit[] {
  const edits: Edit[] = [];
  let open: { from: number; to: number; inserted: Character[] } | null = null;
  let position = 0;
  for (const op of diffSequences(a, b, sameCharacter, editsWithin(Math.max(a.length, b.length)))) {
    if (op.kind === 'same') {
      if (open) edits.push(open);
      open = null;
      position = op.a + 1;
      continue;
    }
    open ??= { from: position, to: position, inserted: [] };
    if (op.kind === 'delete') {
      open.to = op.a + 1;
      position = open.to;
    } else open.inserted.push(b[op.b]!);
  }
  if (open) edits.push(open);
  return edits;
}

/** Whether a character can be written or removed by the merge: text, or an object other than a footnote's mark. */
const writable = (c: Character) => c.ch !== OBJECT_CHARACTER || isWritableObject(c.node);

/** The file's characters as pieces of carried text and carried objects. */
function piecesOf(p: TextPass, characters: readonly Character[]): (TextPiece | ObjectPiece)[] {
  const pieces: (
    { text: string; attributes: Record<string, unknown>; key: string } | ObjectPiece
  )[] = [];
  for (const c of characters) {
    if (c.node) {
      pieces.push({ object: p.ctx.carrier.carryElement(c.node) });
      continue;
    }
    const attributes = p.ctx.carrier.runAttributes(c.attributes ?? {});
    const key = stableKey(attributes);
    const last = pieces.at(-1);
    if (last && 'key' in last && last.key === key) last.text += c.ch;
    else pieces.push({ text: c.ch, attributes, key });
  }
  return pieces.map((piece) =>
    'object' in piece ? piece : { text: piece.text, attributes: piece.attributes },
  );
}

/**
 * Applies edits to the tab's paragraph, `ours` its characters (alike the base's over each edit's stretch, `base`).
 * A stretch holding what the merge never writes is left; one removing an object LiveDoc changed keeps it, noted.
 */
function applyEdits(
  p: TextPass,
  paragraph: Y.XmlElement,
  edits: readonly Edit[],
  stretch: { readonly base: readonly Character[]; readonly ours: readonly Character[] },
): void {
  const offsets = [0];
  for (const c of stretch.ours) offsets.push(offsets.at(-1)! + c.ch.length);
  let changed = false;
  for (const edit of [...edits].reverse()) {
    const { from, to } = edit;
    const removed = stretch.ours.slice(from, to);
    if (!removed.every(writable) || !edit.inserted.every(writable)) {
      if (edit.inserted.some((c) => c.ch === OBJECT_CHARACTER && !c.node))
        leaveOver(p.ctx, 'an element');
      continue;
    }
    const kept = removed.some(
      (c, k) =>
        c.node &&
        objectChanged(
          { element: stretch.base[from + k]!.node!, names: p.ctx.names.base },
          { element: c.node, names: p.ctx.names.ours },
          p.ctx.media,
        ),
    );
    if (kept) {
      p.ctx.notes.push({ element: paragraph, text: 'removed', kind: 'text' });
      continue;
    }
    replaceParagraphText(paragraph, offsets[from]!, offsets[to]!, piecesOf(p, edit.inserted));
    changed = true;
  }
  if (changed) p.ctx.touched.add(paragraph);
}

/** The container's child before `index` that is a paragraph, if any. */
function paragraphBefore(container: Container, index: number): Y.XmlElement | null {
  const children = container.toArray();
  for (let i = index - 1; i >= 0; i--) {
    const node = children[i];
    if (node instanceof Y.XmlElement && node.nodeName === PARAGRAPH) return node;
  }
  return null;
}

/** A unit only the file holds, carried after `after` (first when null); a paragraph without a style takes the one before. */
function addUnit(p: TextPass, after: Y.XmlElement | null, unit: MergeUnit): Y.XmlElement {
  const index = after ? p.container.toArray().indexOf(after) + 1 : 0;
  const element = p.ctx.carrier.carryElement(unit.element);
  // An element not yet in a document reads no attributes: what it carries is asked of the carrier.
  const carried = p.ctx.carrier.paragraphValue('style', unit.element.getAttribute('style'));
  if (unit.kind === 'paragraph' && carried === undefined) {
    const style =
      paragraphBefore(p.container, index)?.getAttribute('style') ??
      unit.element.getAttribute('style');
    if (style !== undefined) element.setAttribute('style', style);
  }
  p.container.insert(index, [element]);
  touchAll(p.ctx, element);
  return element;
}

/** Removes a paragraph the file removed: whole, or its words and the objects it may, the rest kept and noted. */
function removeParagraph(p: TextPass, base: MergeUnit, ours: MergeUnit): void {
  const [b, o] = [charactersOf(base.element), charactersOf(ours.element)];
  // An object LiveDoc changed stays, as a footnote's mark does; the rest goes.
  const changedAt = (k: number) =>
    isWritableObject(o[k]!.node) &&
    isWritableObject(b[k]?.node) &&
    objectChanged(
      { element: b[k].node, names: p.ctx.names.base },
      { element: o[k]!.node, names: p.ctx.names.ours },
      p.ctx.media,
    );
  const stays = o.map((c, k) => !writable(c) || changedAt(k));
  if (!stays.some(Boolean)) {
    p.container.delete(p.container.toArray().indexOf(ours.element), 1);
    p.ctx.touched.delete(ours.element);
    p.ctx.removed++;
    return;
  }
  const edits = o.flatMap((_, k): Edit[] =>
    stays[k] ? [] : [{ from: k, to: k + 1, inserted: [] }],
  );
  applyEdits(p, ours.element, edits, { base: b, ours: o });
  if (o.some((_, k) => changedAt(k)))
    p.ctx.notes.push({ element: ours.element, text: 'removed', kind: 'text' });
}

/** Removes a table the file removed, unless LiveDoc changed it, which keeps it, noted. */
function removeTable(p: TextPass, base: MergeUnit, ours: MergeUnit): void {
  if (sameBlock(base.element, p.ctx.names.base, ours.element, p.ctx.names.ours)) {
    p.container.delete(p.container.toArray().indexOf(ours.element), 1);
    p.ctx.removedTables++;
  } else
    p.ctx.notes.push({ element: firstParagraphOf(ours.element), text: 'removed', kind: 'text' });
}

/** A stretch only the file changed: its units' words changed, its units removed and added. */
export function takeTheirs(p: TextPass, chunk: MergeChunk): void {
  const base = p.base.slice(chunk.base.from, chunk.base.to);
  const ours = p.ours.slice(chunk.ours.from, chunk.ours.to);
  const theirs = p.theirs.slice(chunk.theirs.from, chunk.theirs.to);
  const pairs = [...pairParagraphs(base, theirs), ...pairBlocks(base, theirs)];
  const pairedOf = new Map(pairs.map(([i, j]) => [j, i]));
  const pairedBase = new Set(pairs.map(([i]) => i));
  let after: Y.XmlElement | null = p.ours[chunk.ours.from - 1]?.element ?? null;
  for (let j = 0; j < theirs.length; j++) {
    const unit = theirs[j]!;
    const i = pairedOf.get(j);
    if (i !== undefined) {
      // Ours reads as the base here, unit for unit; a table merges in the held pass.
      const element = ours[i]!.element;
      if (unit.kind === 'paragraph') {
        const [b, o] = [charactersOf(base[i]!.element), charactersOf(element)];
        applyEdits(p, element, editsBetween(b, charactersOf(unit.element)), { base: b, ours: o });
      }
      after = element;
    } else if (unit.kind === 'paragraph' || unit.element.nodeName === TABLE)
      after = addUnit(p, after, unit);
    else leaveOver(p.ctx, kindOfElement(unit.element.nodeName), unit.element);
  }
  base.forEach((unit, i) => {
    if (pairedBase.has(i)) return;
    if (unit.kind === 'paragraph') removeParagraph(p, unit, ours[i]!);
    else if (unit.element.nodeName === TABLE) removeTable(p, unit, ours[i]!);
  });
}

/** The writable objects of the file's paragraphs that the base's do not hold: noted words leave them out. */
function objectsNotNoted(p: TextPass, base: readonly MergeUnit[], theirs: readonly MergeUnit[]) {
  const objects = (units: readonly MergeUnit[], names: typeof p.ctx.names.base) =>
    units.flatMap((u) =>
      u.kind === 'paragraph'
        ? charactersOf(u.element).flatMap((c) =>
            isWritableObject(c.node) ? [{ node: c.node, key: normalKey(c.node, names) }] : [],
          )
        : [],
    );
  const held = new Set(objects(base, p.ctx.names.base).map((o) => o.key));
  for (const o of objects(theirs, p.ctx.names.file))
    if (!held.has(o.key)) leaveOver(p.ctx, kindOfElement(o.node.nodeName));
}

/** A stretch both changed: merged by character when it is one paragraph each side, else LiveDoc's kept and noted. */
export function settleConflict(p: TextPass, chunk: MergeChunk): void {
  const { baseless } = p.ctx;
  const base = p.base.slice(chunk.base.from, chunk.base.to);
  const ours = p.ours.slice(chunk.ours.from, chunk.ours.to);
  const theirs = p.theirs.slice(chunk.theirs.from, chunk.theirs.to);
  const one = (units: readonly MergeUnit[]) =>
    units.length === 1 && units[0]!.kind === 'paragraph' ? units[0]! : null;
  const [b, o, t] = [one(base), one(ours), one(theirs)];
  if (!baseless && b && o && t) {
    const [bc, oc, tc] = [b, o, t].map((u) => charactersOf(u.element)) as [
      Character[],
      Character[],
      Character[],
    ];
    const chunks = mergeSequences(bc, oc, tc, sameCharacter);
    if (chunks.every((c) => c.kind !== 'conflict')) {
      const edits = chunks.flatMap((c): Edit[] =>
        c.kind === 'theirs'
          ? [{ from: c.ours.from, to: c.ours.to, inserted: tc.slice(c.theirs.from, c.theirs.to) }]
          : [],
      );
      // Over each stretch only the file changed, the tab's characters are the base's.
      const aligned = oc.map((_, k) => {
        const c = chunks.find((x) => x.kind === 'theirs' && x.ours.from <= k && k < x.ours.to);
        return c ? bc[c.base.from + (k - c.ours.from)]! : oc[k]!;
      });
      applyEdits(p, o.element, edits, { base: aligned, ours: oc });
      return;
    }
  }
  if (!baseless) settleBlocks(p, base, ours, theirs);
  const paragraphs = (units: readonly MergeUnit[]) =>
    units.flatMap((u) => (u.kind === 'paragraph' ? [u.text] : []));
  // Only the tab changed the stretch's paragraphs: its words stand, nothing to note.
  if (!baseless && stableKey(paragraphs(base)) === stableKey(paragraphs(theirs))) return;
  objectsNotNoted(p, base, theirs);
  const words = paragraphs(theirs).map((text) => text.split(OBJECT_CHARACTER).join(''));
  const text = words.length > 0 ? words.join('\n') : 'removed';
  const own = ours.find((u) => u.kind === 'paragraph');
  const index = own
    ? null
    : chunk.ours.from > 0
      ? p.container.toArray().indexOf(p.ours[chunk.ours.from - 1]!.element) + 1
      : 0;
  const element =
    own?.element ??
    paragraphBefore(p.container, index!) ??
    (p.container.toArray().find((n) => n instanceof Y.XmlElement && n.nodeName === PARAGRAPH) as
      Y.XmlElement | undefined) ??
    null;
  p.ctx.notes.push({ element, text, kind: 'text' });
}

/** The tables of a stretch both changed: one the file removed goes unless LiveDoc changed it; one it added is listed. */
function settleBlocks(
  p: TextPass,
  base: readonly MergeUnit[],
  ours: readonly MergeUnit[],
  theirs: readonly MergeUnit[],
): void {
  const inOurs = new Map(pairBlocks(base, ours));
  const inFile = new Set(pairBlocks(base, theirs).map(([i]) => i));
  const added = new Set(pairBlocks(base, theirs).map(([, j]) => j));
  base.forEach((unit, i) => {
    const o = inOurs.get(i);
    if (unit.element.nodeName !== TABLE || o === undefined || inFile.has(i)) return;
    removeTable(p, unit, ours[o]!);
  });
  theirs.forEach((unit, j) => {
    if (unit.kind === 'block' && unit.element.nodeName === TABLE && !added.has(j))
      leaveOver(p.ctx, 'a table', unit.element);
  });
}
