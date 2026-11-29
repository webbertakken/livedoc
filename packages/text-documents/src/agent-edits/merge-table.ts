// A table merged (docs/specs/027-repositories/native-files.md "A text document", both moved: Tables): its rows three
// ways by their cells' words, each row both still hold cell by cell, each cell as the body (merge-container.ts); its own
// settings, its rows' and its cells' one property at a time. A table whose columns one side changed is the file's whole
// when LiveDoc left it as the base had it, else LiveDoc's, the file's noted as a lost local value.
import * as Y from 'yjs';
import { stableKey } from '../compare/compare-tokens';
import { TABLE_CELL, TABLE_HEADER, TABLE_ROW } from '../live/live-names';
import { valueWords } from './formatting-words';
import {
  firstParagraphOf,
  mergeContainer,
  sameBlock,
  touchAll,
  type MergeContext,
} from './merge-container';
import { withoutKept } from './merge-normal';
import { mergeProperty } from './merge-property';
import { mergeSequences } from './merge-sequences';
import { pairParagraphs, pairWithBase, sameUnit, wordsOf, type MergeUnit } from './merge-side';

type Triple = {
  readonly base: Y.XmlElement;
  readonly ours: Y.XmlElement;
  readonly file: Y.XmlElement;
};

const rowsOf = (table: Y.XmlElement) =>
  table
    .toArray()
    .filter((n): n is Y.XmlElement => n instanceof Y.XmlElement && n.nodeName === TABLE_ROW);

const cellsOf = (row: Y.XmlElement) =>
  row
    .toArray()
    .filter(
      (n): n is Y.XmlElement =>
        n instanceof Y.XmlElement && (n.nodeName === TABLE_CELL || n.nodeName === TABLE_HEADER),
    );

const spanOf = (cell: Y.XmlElement, key: string) => {
  const value = cell.getAttribute(key) as unknown;
  return typeof value === 'number' ? value : 1;
};

/** How many columns a table has: its first row's cells' spans. */
export const columnsOf = (table: Y.XmlElement): number =>
  cellsOf(rowsOf(table)[0] ?? new Y.XmlElement(TABLE_ROW)).reduce(
    (n, c) => n + spanOf(c, 'colspan'),
    0,
  );

/** How a row's cells lie: each cell's kind and spans. */
export const rowLayout = (row: Y.XmlElement): string =>
  cellsOf(row)
    .map((c) => `${c.nodeName}:${spanOf(c, 'colspan')}:${spanOf(c, 'rowspan')}`)
    .join(',');

/** A table's rows as units, each read by its cells' words. */
const rowUnits = (table: Y.XmlElement): MergeUnit[] =>
  rowsOf(table).map((row) => ({
    kind: 'paragraph',
    text: cellsOf(row).map(wordsOf).join('\u001f'),
    element: row,
  }));

/** Each property of an element's attributes as it means, objects one level in (`props.shading`). */
function propertiesOf(element: Y.XmlElement, keys: readonly string[]): Map<string, unknown> {
  const out = new Map<string, unknown>();
  for (const key of keys) {
    const value = withoutKept(element.getAttribute(key) as unknown);
    if (value === undefined) continue;
    if (value && typeof value === 'object' && !Array.isArray(value))
      for (const [k, v] of Object.entries(value)) out.set(`${key}.${k}`, v);
    else out.set(key, value);
  }
  return out;
}

/**
 * The element's properties merged into the tab's, one at a time; what one side leaves unsaid among `saidByBoth` is
 * left as it is. Returns each clash in words, `name` before each property.
 */
function mergeAttributes(
  t: Triple,
  keys: readonly string[],
  name: string,
  saidByBoth: readonly string[] = [],
): { changed: boolean; conflicts: string[] } {
  const [base, ours, file] = [t.base, t.ours, t.file].map((e) => propertiesOf(e, keys)) as [
    Map<string, unknown>,
    Map<string, unknown>,
    Map<string, unknown>,
  ];
  const key = (m: Map<string, unknown>, path: string) => stableKey(m.get(path) ?? null);
  let changed = false;
  const conflicts: string[] = [];
  for (const path of new Set([...base.keys(), ...ours.keys(), ...file.keys()])) {
    if (saidByBoth.includes(path) && !(base.has(path) && ours.has(path) && file.has(path)))
      continue;
    const merged = mergeProperty(key(base, path), key(ours, path), key(file, path));
    if (merged === 'conflict')
      conflicts.push(`${name} ${path.split('.').at(-1)} ${valueWords(file.get(path))}`);
    if (merged !== 'take') continue;
    changed = true;
    const [attribute, inner] = path.split('.') as [string, string | undefined];
    const raw = t.file.getAttribute(attribute) as unknown;
    if (inner === undefined) {
      if (raw === undefined) t.ours.removeAttribute(attribute);
      else t.ours.setAttribute(attribute, raw as string);
      continue;
    }
    const held = {
      ...((t.ours.getAttribute(attribute) as Record<string, unknown> | undefined) ?? {}),
    };
    const value = (raw as Record<string, unknown> | undefined)?.[inner];
    if (value === undefined) delete held[inner];
    else held[inner] = value;
    if (Object.keys(held).length === 0) t.ours.removeAttribute(attribute);
    else t.ours.setAttribute(attribute, held as unknown as string);
  }
  return { changed, conflicts };
}

/** Whether a side changed the table's columns: their number, or how a row both hold lies. */
function columnsChanged(base: Y.XmlElement, side: Y.XmlElement): boolean {
  if (columnsOf(base) !== columnsOf(side)) return true;
  const [b, s] = [rowUnits(base), rowUnits(side)];
  return [...pairWithBase(b, s)].some(
    ([i, j]) => rowLayout(b[i]!.element) !== rowLayout(s[j]!.element),
  );
}

/** Notes the file's table on the tab's, as a lost local value. */
const noteTable = (ctx: MergeContext, ours: Y.XmlElement) =>
  ctx.notes.push({ element: firstParagraphOf(ours), text: "the file's table", kind: 'table' });

/** The table merged into the tab's. */
export function mergeTable(ctx: MergeContext, t: Triple): void {
  const { names } = ctx;
  const fileSame = sameBlock(t.base, names.base, t.file, names.file);
  if (fileSame) return;
  if (columnsChanged(t.base, t.file) || columnsChanged(t.base, t.ours)) {
    if (columnsChanged(t.base, t.file) && sameBlock(t.base, names.base, t.ours, names.ours)) {
      const parent = t.ours.parent as Y.XmlFragment | Y.XmlElement;
      const index = parent.toArray().indexOf(t.ours);
      const taken = ctx.carrier.carryElement(t.file);
      parent.insert(index, [taken]);
      parent.delete(index + 1, 1);
      touchAll(ctx, taken);
    } else noteTable(ctx, t.ours);
    return;
  }
  const conflicts: string[] = [];
  const own = mergeAttributes(t, ['align', 'indent'], 'table', ['indent']);
  conflicts.push(...own.conflicts);
  const [base, ours, file] = [t.base, t.ours, t.file].map(rowUnits) as [
    MergeUnit[],
    MergeUnit[],
    MergeUnit[],
  ];
  const toOurs = pairWithBase(base, ours);
  const toFile = pairWithBase(base, file);
  let clashed = false;
  for (const chunk of mergeSequences(base, ours, file, sameUnit)) {
    if (chunk.kind !== 'theirs' && chunk.kind !== 'conflict') continue;
    const b = base.slice(chunk.base.from, chunk.base.to);
    const f = file.slice(chunk.theirs.from, chunk.theirs.to);
    const pairs = pairParagraphs(b, f);
    const pairedFile = new Set(pairs.map(([, j]) => j));
    const pairedBase = new Set(pairs.map(([i]) => i));
    if (chunk.kind === 'conflict') {
      // Rows only one side holds, in a stretch both changed: the file's table is noted whole.
      if (f.some((_, j) => !pairedFile.has(j)) || b.some((_, i) => !pairedBase.has(i)))
        clashed = true;
      continue;
    }
    let after = ours[chunk.ours.from - 1]?.element ?? null;
    f.forEach((unit, j) => {
      const i = pairs.find(([, y]) => y === j)?.[0];
      if (i !== undefined) {
        after = ours[chunk.ours.from + i]!.element;
        return;
      }
      const row = ctx.carrier.carryElement(unit.element);
      t.ours.insert(after ? t.ours.toArray().indexOf(after) + 1 : 0, [row]);
      touchAll(ctx, row);
      after = row;
    });
    b.forEach((unit, i) => {
      if (pairedBase.has(i)) return;
      const row = ours[chunk.ours.from + i]!.element;
      if (sameBlock(unit.element, names.base, row, names.ours))
        t.ours.delete(t.ours.toArray().indexOf(row), 1);
      else clashed = true;
    });
  }
  const alive = new Set(t.ours.toArray());
  base.forEach((unit, i) => {
    const [o, f] = [toOurs.get(i), toFile.get(i)];
    if (o === undefined || f === undefined || !alive.has(ours[o]!.element)) return;
    const row = { base: unit.element, ours: ours[o]!.element, file: file[f]!.element };
    conflicts.push(...mergeAttributes(row, ['height', 'heightRule', 'breaks'], 'row').conflicts);
    const [bc, oc, fc] = [row.base, row.ours, row.file].map(cellsOf);
    bc!.forEach((cell, k) => {
      const triple = { base: cell, ours: oc![k]!, file: fc![k]! };
      conflicts.push(
        ...mergeAttributes(triple, ['props', 'colwidth'], 'cell', ['props.padding']).conflicts,
      );
      mergeContainer(ctx, triple);
    });
  });
  if (clashed) noteTable(ctx, t.ours);
  if (conflicts.length > 0)
    ctx.notes.push({
      element: firstParagraphOf(t.ours),
      text: `formatting: ${conflicts.join('; ')}`,
      kind: 'formatting',
    });
}
