// What stands in the writing that is not a person's own (docs/specs/034-text-documents/review.md "How a suggestion is
// kept", the room's judge). Two writings that read the same are not the same writing: words taken out and written again
// are new words, and what somebody types in the old ones meanwhile goes with them, as do the comments on them. So this
// reads the writing by Yjs' own identity, and everybody else's marks where a person's own suggestion holds them.
import * as Y from 'yjs';
import {
  CELL_MERGE,
  CELL_SPLIT,
  DELETION_MARK,
  FORMAT_CHANGE_MARK,
  INSERTION_MARK,
  PARAGRAPH,
  PARAGRAPH_FORMAT_CHANGE,
  TABLE,
  TABLE_CELL,
  TABLE_HEADER,
  TABLE_ROW,
} from './live-names';
import { cellsOf } from './live-cell-reshapes';
import { canonical, elementsOf, isSuggestionMark } from './live-suggestion-marks';
import { ownBy } from './live-suggestions-own';

/** Items that stand side by side as one writer made them: a run of characters, or one element. */
type Stretch = { readonly client: number; readonly clock: number; readonly length: number };

/**
 * What a suggestion rewrites as one: a paragraph with those its author's breaks tie to it, a table whose cells are
 * merged or split, else a table's rows and cells without their writing, or a block.
 */
type Place = {
  /** What of it is not the person's own. */
  readonly theirs: Stretch[];
  /** How that reads: its characters, its elements' names; of a table that is rewritten whole, which one it is. */
  reading: string;
  readonly whole: boolean;
  /** Whether a suggestion of the person's stands in it. */
  suggested: boolean;
};

type Writing = {
  readonly places: Place[];
  /** What is the person's own. */
  readonly own: Stretch[];
  /** Every item that stands, for each client by its clock. */
  readonly standing: Map<number, Stretch[]>;
  /** For each mark of somebody else's on what is the person's own: what it covers, as it reads. */
  readonly marked: Map<string, string>;
};

const ELEMENT_MARKS = [
  INSERTION_MARK,
  DELETION_MARK,
  PARAGRAPH_FORMAT_CHANGE,
  CELL_MERGE,
  CELL_SPLIT,
] as const;
const TEXT_MARKS = [INSERTION_MARK, DELETION_MARK, FORMAT_CHANGE_MARK] as const;

type Item = NonNullable<Y.AbstractType<unknown>['_item']>;

const STRUCTURE = new Set<string>([TABLE_ROW, TABLE_CELL, TABLE_HEADER]);

const identityOf = (element: Y.XmlElement): string =>
  element._item ? `${element._item.id.client}:${element._item.id.clock}` : '';

/** The tables a merge or a split of `key`'s stands in, by identity: their writing moves between their cells. */
function reshapedTables(fragment: Y.XmlFragment | Y.XmlElement, key: string, into: Set<string>) {
  for (const node of elementsOf(fragment)) {
    if (!(node instanceof Y.XmlElement) || node.nodeName === PARAGRAPH) continue;
    if (node.nodeName === TABLE) {
      const reshaped = cellsOf(node).some((cell) =>
        [CELL_MERGE, CELL_SPLIT].some((name) => ownBy(cell.getAttribute(name) as unknown, key)),
      );
      if (reshaped) into.add(identityOf(node));
    }
    reshapedTables(node, key, into);
  }
  return into;
}

/** Reads one body, header, footer or note as `key`'s own and everybody else's, the tables in `reshaped` each whole. */
function writingOf(fragment: Y.XmlFragment, key: string, reshaped: ReadonlySet<string>): Writing {
  const writing: Writing = { places: [], own: [], standing: new Map(), marked: new Map() };

  const newPlace = (table?: string): Place => {
    const place: Place = {
      theirs: [],
      reading: table ?? '',
      suggested: false,
      whole: table !== undefined,
    };
    writing.places.push(place);
    return place;
  };

  const add = (
    place: Place,
    item: Item,
    reads: string,
    own: boolean,
    marks: readonly (readonly [string, unknown])[],
  ) => {
    const stretch = { client: item.id.client, clock: item.id.clock, length: item.length };
    const standing = writing.standing.get(stretch.client);
    if (standing) standing.push(stretch);
    else writing.standing.set(stretch.client, [stretch]);
    if (marks.some(([, value]) => ownBy(value, key))) place.suggested = true;
    if (!own) {
      place.theirs.push(stretch);
      if (!place.whole) place.reading += reads;
      return;
    }
    writing.own.push(stretch);
    for (const [name, value] of marks) {
      if (!isSuggestionMark(value) || ownBy(value, key)) continue;
      const mark = `${name} ${JSON.stringify(canonical(value))}`;
      writing.marked.set(mark, (writing.marked.get(mark) ?? '') + reads);
    }
  };

  const addText = (place: Place, text: Y.XmlText, inOwn: boolean) => {
    const format = new Map<string, unknown>();
    for (let item = text._start; item; item = item.right) {
      if (item.deleted) continue;
      if (item.content instanceof Y.ContentFormat) {
        format.set(item.content.key, item.content.value);
        continue;
      }
      if (!item.countable) continue;
      const reads = item.content instanceof Y.ContentString ? item.content.str : '￼';
      const own = inOwn || ownBy(format.get(INSERTION_MARK), key);
      add(
        place,
        item,
        reads,
        own,
        TEXT_MARKS.map((name) => [name, format.get(name)] as const),
      );
    }
  };

  const addElement = (place: Place, element: Y.XmlElement, inOwn: boolean): boolean => {
    const marks = ELEMENT_MARKS.map(
      (name) => [name, element.getAttribute(name) as unknown] as const,
    );
    const own = inOwn || ownBy(marks[0]![1], key);
    if (element._item) add(place, element._item, `<${element.nodeName}>`, own, marks);
    return own;
  };

  const visit = (
    parent: Y.XmlFragment | Y.XmlElement,
    inOwn: boolean,
    // The table this stands in that is read whole; the table whose rows and cells these are.
    whole: Place | null,
    table: Place | null,
  ): void => {
    let last: Place | null = null;
    for (const node of elementsOf(parent)) {
      if (node instanceof Y.XmlText) {
        addText(whole ?? newPlace(), node, inOwn);
        continue;
      }
      if (node.nodeName === PARAGRAPH) {
        const tied: Place | null = ownBy(node.getAttribute(INSERTION_MARK) as unknown, key)
          ? last
          : null;
        const place: Place = whole ?? tied ?? newPlace();
        last = place;
        addElement(place, node, inOwn);
        for (const child of elementsOf(node))
          if (child instanceof Y.XmlText) addText(place, child, inOwn);
          else addElement(place, child, inOwn);
        continue;
      }
      const identity = node.nodeName === TABLE ? identityOf(node) : '';
      const read = whole ?? (reshaped.has(identity) ? newPlace(identity) : null);
      const place = read ?? (STRUCTURE.has(node.nodeName) ? table : null) ?? newPlace();
      const own = addElement(place, node, inOwn);
      // A break of theirs ties its paragraph to the one before it, past what of theirs stands between.
      if (!own) last = null;
      visit(node, own, read, node.nodeName === TABLE ? place : table);
    }
  };
  visit(fragment, false, null, null);
  for (const stretches of writing.standing.values()) stretches.sort((a, b) => a.clock - b.clock);
  return writing;
}

/** How many of a stretch's items no longer stand. */
function goneOf(stretch: Stretch, standing: Writing['standing']): number {
  const end = stretch.clock + stretch.length;
  const held = standing.get(stretch.client) ?? [];
  let low = 0;
  let high = held.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (held[middle]!.clock + held[middle]!.length <= stretch.clock) low = middle + 1;
    else high = middle;
  }
  let gone = stretch.length;
  for (; low < held.length && held[low]!.clock < end; low++) {
    const from = Math.max(held[low]!.clock, stretch.clock);
    gone -= Math.min(held[low]!.clock + held[low]!.length, end) - from;
  }
  return gone;
}

/** Whether `part` is what is left of `whole` with some of its characters taken out. */
function isLeftOf(part: string, whole: string): boolean {
  let at = 0;
  for (const char of part) {
    at = whole.indexOf(char, at) + char.length;
    if (at < char.length) return false;
  }
  return true;
}

/**
 * Whether what is not `key`'s own is the same writing still, not only the same words: nothing of it is taken out and
 * written again but where a suggestion of theirs stands (a paragraph their break splits is written anew after it, as is
 * a merged cell), or where `writers`, the clients the update comes from, wrote it themselves. And everybody else's marks
 * on what is their own are as they were: none new, none on other words, none gone but with the words it was on.
 */
export function leavesTheirs(
  before: Y.XmlFragment,
  after: Y.XmlFragment,
  key: string,
  writers: ReadonlySet<number>,
): boolean {
  const reshaped = reshapedTables(after, key, reshapedTables(before, key, new Set()));
  const was = writingOf(before, key, reshaped);
  const now = writingOf(after, key, reshaped);

  const suggested = new Map<string, number>();
  for (const place of now.places)
    if (place.suggested) suggested.set(place.reading, (suggested.get(place.reading) ?? 0) + 1);
  for (const place of was.places) {
    const rewritten = place.theirs.some(
      (stretch) => !writers.has(stretch.client) && goneOf(stretch, now.standing) > 0,
    );
    if (!rewritten || place.suggested) continue;
    const left = suggested.get(place.reading) ?? 0;
    if (left === 0) return false;
    suggested.set(place.reading, left - 1);
  }

  const withdrawn = was.own.reduce((sum, stretch) => sum + goneOf(stretch, now.standing), 0);
  for (const [mark, covers] of now.marked)
    if (!isLeftOf(covers, was.marked.get(mark) ?? '')) return false;
  for (const [mark, covers] of was.marked)
    if (covers.length - (now.marked.get(mark) ?? '').length > withdrawn) return false;
  return true;
}
