// A container merged as the body is (docs/specs/027-repositories/native-files.md "A text document", both moved): a
// tab's body, or a table's cell, of the base, the tab and the file. The text pass takes what only the file added,
// removed or changed in words (merge-text.ts); then every paragraph and table all three still hold merges its
// formatting, objects and cells (merge-formatting.ts, merge-table.ts). What the merge cannot write is left over, listed.
import * as Y from 'yjs';
import { normalKey, unsaidOf, type SideNames } from './merge-normal';
import { paragraphElementsOf } from '../live/live-tables';
import { PARAGRAPH, TABLE, TABLE_CELL, TABLE_HEADER, TABLE_ROW } from '../live/live-names';
import type { MergeCarrier } from './carry-element';
import { formattedOtherwise, mergeFormatting } from './merge-formatting';
import type { MergeNote } from './merge-notes';
import type { MergeMedia } from './merge-objects';
import { mergeSequences } from './merge-sequences';
import { mergeUnitsOf, pairWithBase, sameUnit, type MergeUnit } from './merge-side';
import { mergeTable } from './merge-table';
import { settleConflict, takeTheirs } from './merge-text';
import { kindOfElement, pairChanges, type UnappliedChange } from './unapplied-changes';

export type Container = Y.XmlFragment | Y.XmlElement;

/** One container of each side: the base's, the tab's and the file's. */
export type Containers = {
  readonly base: Container;
  readonly ours: Container;
  readonly file: Container;
};

/** What a merge shares across its containers. */
export type MergeContext = {
  readonly carrier: MergeCarrier;
  readonly media: MergeMedia;
  /** What each side's ids mean; the tab's read again before each held pass, as the merge adds styles and lists. */
  readonly names: { readonly base: SideNames; readonly file: SideNames; ours: SideNames };
  readonly touched: Set<Y.XmlElement>;
  readonly notes: MergeNote[];
  readonly leftovers: UnappliedChange[];
  /** The file's paragraphs by their number in its reading order. */
  readonly fileNumbers: ReadonlyMap<Y.XmlElement, number>;
  /** No base was found: every stretch where the file differs is LiveDoc's, the file's noted. */
  readonly baseless: boolean;
  removed: number;
  removedTables: number;
};

const isElement = (node: unknown, name: string): node is Y.XmlElement =>
  node instanceof Y.XmlElement && node.nodeName === name;

/** A table's paragraphs in reading order, its nested tables' too. */
export function tableParagraphs(table: Y.XmlElement): Y.XmlElement[] {
  return table
    .toArray()
    .filter((row) => isElement(row, TABLE_ROW))
    .flatMap((row) =>
      row
        .toArray()
        .filter((cell) => isElement(cell, TABLE_CELL) || isElement(cell, TABLE_HEADER))
        .flatMap((cell) => paragraphElementsOf(cell)),
    );
}

/** A unit's first paragraph: itself, or a table's first. */
export const firstParagraphOf = (element: Y.XmlElement): Y.XmlElement | null =>
  element.nodeName === PARAGRAPH
    ? element
    : element.nodeName === TABLE
      ? (tableParagraphs(element)[0] ?? null)
      : null;

/** The file's paragraph number of a unit of the file, where it has one. */
export function fileNumberOf(ctx: MergeContext, element: Y.XmlElement): number | undefined {
  const first = firstParagraphOf(element);
  return first ? ctx.fileNumbers.get(first) : undefined;
}

/** Adds an item not applied, with the file's paragraph where it has one. */
export function leaveOver(
  ctx: MergeContext,
  kind: UnappliedChange['kind'],
  element?: Y.XmlElement,
) {
  const paragraph = element ? fileNumberOf(ctx, element) : undefined;
  ctx.leftovers.push(paragraph === undefined ? { kind } : { kind, paragraph });
}

/** Whether two blocks of a table's kind mean alike, what one leaves unsaid set aside. */
export const sameBlock = (
  a: Y.XmlElement,
  an: SideNames,
  b: Y.XmlElement,
  bn: SideNames,
): boolean => normalKey(a, an, unsaidOf(a, b)) === normalKey(b, bn, unsaidOf(a, b));

/** What the file changed in a unit the tab removed: left over, listed. */
function fileOnly(ctx: MergeContext, base: MergeUnit, file: MergeUnit): void {
  if (base.kind === 'paragraph' && file.kind === 'paragraph') {
    const kinds = pairChanges(
      { element: base.element, names: ctx.names.base },
      { element: file.element, names: ctx.names.file },
    );
    const own = formattedOtherwise(
      { element: base.element, names: ctx.names.base },
      { element: file.element, names: ctx.names.file },
    );
    for (const kind of new Set([...kinds, ...(own ? (['formatting'] as const) : [])]))
      leaveOver(ctx, kind, file.element);
  } else if (!sameBlock(base.element, ctx.names.base, file.element, ctx.names.file))
    leaveOver(ctx, kindOfElement(file.element.nodeName), file.element);
}

/** The container merged: the text pass, then each paragraph and table all three still hold. */
export function mergeContainer(ctx: MergeContext, c: Containers): void {
  const [base, ours, file] = [c.base, c.ours, c.file].map(mergeUnitsOf) as [
    MergeUnit[],
    MergeUnit[],
    MergeUnit[],
  ];
  const toOurs = pairWithBase(base, ours);
  const toFile = pairWithBase(base, file);
  const held: [MergeUnit, MergeUnit, MergeUnit][] = [];
  if (!ctx.baseless)
    base.forEach((unit, i) => {
      const [o, f] = [toOurs.get(i), toFile.get(i)];
      if (f === undefined) return;
      if (o === undefined) fileOnly(ctx, unit, file[f]!);
      else held.push([unit, ours[o]!, file[f]!]);
    });
  // Each list the file shares with the tab, as a paragraph both hold in a list says.
  for (const [, o, f] of held) {
    const [ol, fl] = [o.element.getAttribute('list'), f.element.getAttribute('list')] as unknown[];
    if (o.kind === 'paragraph' && ol && fl)
      ctx.carrier.pairList((fl as { id: string }).id, (ol as { id: string }).id);
  }
  const pass = { container: c.ours, base, ours, theirs: file, ctx };
  for (const chunk of mergeSequences(base, ours, file, sameUnit))
    if (chunk.kind === 'theirs' && !ctx.baseless) takeTheirs(pass, chunk);
    else if (chunk.kind === 'conflict' || chunk.kind === 'theirs') settleConflict(pass, chunk);
  if (ctx.baseless) return;
  ctx.names.ours = ctx.carrier.oursNames();
  const alive = new Set(c.ours.toArray());
  for (const [b, o, f] of held) {
    if (!alive.has(o.element) || b.element.nodeName !== o.element.nodeName) continue;
    if (o.element.nodeName !== f.element.nodeName) continue;
    if (o.kind === 'paragraph') {
      const merged = mergeFormatting(
        {
          base: { element: b.element, names: ctx.names.base },
          ours: { element: o.element, names: ctx.names.ours },
          file: { element: f.element, names: ctx.names.file },
        },
        ctx.carrier,
        ctx.media,
      );
      if (merged.changed) ctx.touched.add(o.element);
      if (merged.conflicts.length > 0)
        ctx.notes.push({
          element: o.element,
          text: `formatting: ${merged.conflicts.join('; ')}`,
          kind: 'formatting',
        });
    } else if (o.element.nodeName === TABLE)
      mergeTable(ctx, { base: b.element, ours: o.element, file: f.element });
  }
}

/** Marks a carried element's paragraphs touched, for the result lines. */
export function touchAll(ctx: MergeContext, element: Y.XmlElement): void {
  for (const paragraph of element.nodeName === PARAGRAPH ? [element] : tableParagraphs(element))
    ctx.touched.add(paragraph);
}
