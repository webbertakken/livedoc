// A text box's lists (docs/specs/035-pdf-documents/editing-text.md "Lists"): a paragraph whose text, after its tabs,
// starts with a bullet or a number and one space is a list item, its tabs its level. Enter continues a list or ends
// it, ⇥ and ⇧⇥ indent and outdent its items, Format > List sets them, and each renumbers the list it changes. Each
// answer is the box's words and its selection after, one edit of the box. Pure: text and numbers only.
import { BoxText } from './box-text';

/** (default) A tab stop's step, in ems of the box's size: 18 points at 12, a usual list indent. Safe range 0.5 to 4. */
export const PDF_TEXT_TAB_EM = 1.5;
/** (default) A list's levels: a text document's lists have 9, and few go past 4. */
export const PDF_TEXT_LIST_LEVELS = 8;

const TAB = '\t';
const BREAK = '\n';
/** (default) The bullets a list item may start with; the first is the one Format > List puts. */
const BULLETS = ['•', '◦', '▪', '‣', '–', '-', '*'] as const;
const NUMBER = /^(?:(\d{1,4})|([a-z])|([A-Z]))([.)]) /;

export type NumberForm = 'digits' | 'lower' | 'upper';

export type ListMarker =
  | { readonly kind: 'bullet'; readonly bullet: string }
  | {
      readonly kind: 'number';
      readonly value: number;
      readonly form: NumberForm;
      readonly close: '.' | ')';
    };

/** A paragraph read as a list item: where it starts, its level, where its marker starts and its text after it. */
export type ListItem = {
  readonly start: number;
  readonly end: number;
  readonly level: number;
  readonly markerStart: number;
  readonly textStart: number;
  readonly marker: ListMarker;
};

export type ListKind = 'bulleted' | 'numbered' | 'none';

export type ListChange =
  'continued' | 'ended' | 'indented' | 'outdented' | 'bulleted' | 'numbered' | 'none';

/** A box's words and selection after a list change; `changed` false where nothing could change (a level's limit). */
export type ListEdit = {
  readonly words: BoxText;
  readonly start: number;
  readonly end: number;
  readonly changed: boolean;
};

type Paragraph = { readonly start: number; readonly end: number };
type Splice = { readonly from: number; readonly to: number; readonly text: string };

/** The box's paragraphs, each its start and the index of its line break, or the text's end. */
function paragraphsOf(plain: string): Paragraph[] {
  const out: Paragraph[] = [];
  let start = 0;
  for (;;) {
    const end = plain.indexOf(BREAK, start);
    out.push({ start, end: end === -1 ? plain.length : end });
    if (end === -1) return out;
    start = end + 1;
  }
}

function itemOf(plain: string, { start, end }: Paragraph): ListItem | null {
  let at = start;
  while (at < end && plain[at] === TAB) at += 1;
  const level = at - start;
  if (level >= PDF_TEXT_LIST_LEVELS) return null;
  const rest = plain.slice(at, end + 1);
  const bullet = BULLETS.find((each) => rest.startsWith(`${each} `));
  if (bullet) {
    const marker: ListMarker = { kind: 'bullet', bullet };
    return { start, end, level, markerStart: at, textStart: at + bullet.length + 1, marker };
  }
  const number = NUMBER.exec(rest);
  if (!number) return null;
  const [whole, digits, lower, upper, close] = number;
  const letter = lower ?? upper;
  const marker: ListMarker = {
    kind: 'number',
    value: digits ? Number(digits) : letter!.toLowerCase().charCodeAt(0) - 96,
    form: digits ? 'digits' : lower ? 'lower' : 'upper',
    close: close as '.' | ')',
  };
  return { start, end, level, markerStart: at, textStart: at + whole.length, marker };
}

/** A number in its form; a letter past z counts on in digits. */
function numberText(value: number, form: NumberForm): string {
  if (form === 'digits' || value > 26 || value < 1) return String(value);
  const letter = String.fromCharCode(96 + value);
  return form === 'upper' ? letter.toUpperCase() : letter;
}

const markerText = (marker: ListMarker): string =>
  marker.kind === 'bullet'
    ? marker.bullet
    : `${numberText(marker.value, marker.form)}${marker.close}`;

/** The marker after `marker`: the same bullet, or the next number in the same form. */
const nextOf = (marker: ListMarker): ListMarker =>
  marker.kind === 'bullet' ? marker : { ...marker, value: marker.value + 1 };

const FIRST_NUMBER: ListMarker = { kind: 'number', value: 1, form: 'digits', close: '.' };
const FIRST_BULLET: ListMarker = { kind: 'bullet', bullet: BULLETS[0] };

/** Where an index lands once the splices, in order and apart, are made: past what replaced it, or was put at it. */
function mapped(index: number, splices: readonly Splice[]): number {
  let delta = 0;
  for (const { from, to, text } of splices) {
    if (to <= index) delta += text.length - (to - from);
    else if (from < index) return from + delta + text.length;
  }
  return index + delta;
}

/** The splices, in order and apart, made last first; each put in the look of the character it stands before. */
function spliced(words: BoxText, splices: readonly Splice[]): BoxText {
  const length = BoxText.plain(words).length;
  return splices.toReversed().reduce((text, { from, to, text: put }) => {
    const like = (to < length ? BoxText.runAt(text, to + 1) : null) ?? BoxText.runAt(text, from);
    return put && like
      ? BoxText.put(text, from, to, put, like)
      : BoxText.replace(text, from, to, put, 0);
  }, words);
}

/** The splices that renumber the lists holding paragraphs `first` to `last`, and the one after `last`. */
function renumbering(plain: string, first: number, last: number): Splice[] {
  const paragraphs = paragraphsOf(plain);
  const items = paragraphs.map((each) => itemOf(plain, each));
  let from = Math.max(0, first - 1);
  while (from > 0 && items[from - 1]) from -= 1;
  let to = Math.min(paragraphs.length - 1, last + 1);
  while (to < paragraphs.length - 1 && items[to + 1]) to += 1;
  const splices: Splice[] = [];
  const counts = new Map<number, ListMarker & { kind: 'number' }>();
  for (let at = from; at <= to; at += 1) {
    const item = items[at];
    if (!item) {
      counts.clear();
      continue;
    }
    for (const level of counts.keys()) if (level > item.level) counts.delete(level);
    if (item.marker.kind === 'bullet') {
      counts.delete(item.level);
      continue;
    }
    const counted = counts.get(item.level);
    const marker = counted ? { ...counted, value: counted.value + 1 } : item.marker;
    counts.set(item.level, marker);
    const want = markerText(marker);
    const markerEnd = item.textStart - 1;
    if (plain.slice(item.markerStart, markerEnd) !== want)
      splices.push({ from: item.markerStart, to: markerEnd, text: want });
  }
  return splices;
}

/** The splices made to the words and the selection, then the lists around paragraphs `first` to `last` renumbered. */
function edited(
  words: BoxText,
  start: number,
  end: number,
  splices: readonly Splice[],
  [first, last]: readonly [number, number],
): ListEdit {
  const once = spliced(words, splices);
  const renumbered = renumbering(BoxText.plain(once), first, last);
  const after = spliced(once, renumbered);
  const at = (index: number) => mapped(mapped(index, splices), renumbered);
  return {
    words: after,
    start: at(start),
    end: at(end),
    changed: splices.length > 0 || renumbered.length > 0,
  };
}

/** The paragraphs a selection touches, by index. */
function touchedBy(paragraphs: readonly Paragraph[], start: number, end: number): [number, number] {
  const first = paragraphs.findIndex((each) => start <= each.end);
  const last = paragraphs.findIndex((each) => end <= each.end);
  return [Math.max(0, first), Math.max(0, last)];
}

export const BoxList = {
  /** The paragraph starting at `start` read as a list item, or null where it is none. */
  itemAt: (plain: string, start: number): ListItem | null => {
    const end = plain.indexOf(BREAK, start);
    return itemOf(plain, { start, end: end === -1 ? plain.length : end });
  },

  /** Each list item's paragraph start and where its text after the marker starts: its lines after its first hang. */
  hangs: (plain: string): Map<number, number> =>
    new Map(
      paragraphsOf(plain).flatMap((each) => {
        const item = itemOf(plain, each);
        return item ? [[item.start, item.textStart] as const] : [];
      }),
    ),

  /** Where a tab at `pen` from the box's left edge moves it to: the next stop past it. */
  tabStop: (pen: number, size: number): number => {
    const step = PDF_TEXT_TAB_EM * size;
    return (Math.floor(pen / step + 1e-6) + 1) * step;
  },

  /**
   * Enter with the selection `start` to `end`: in a list item, the next item, or the list ended where the item holds
   * only its marker; null where the caret is in no list item, for a plain line break.
   */
  enter: (
    words: BoxText,
    start: number,
    end: number,
  ): (ListEdit & { change: ListChange }) | null => {
    const plain = BoxText.plain(words);
    const paragraphs = paragraphsOf(plain);
    const [first, last] = touchedBy(paragraphs, start, end);
    if (first !== last) return null;
    const item = itemOf(plain, paragraphs[first]!);
    if (!item) return null;
    if (plain.slice(item.textStart, item.end).trim() === '' && start === end) {
      const splices = [{ from: item.start, to: item.end, text: '' }];
      const ended = edited(words, start, end, splices, [first, first]);
      return { ...ended, change: 'ended' };
    }
    // The caret in the item's tabs or marker breaks after the marker.
    const from = Math.max(start, item.textStart);
    const to = Math.max(end, from);
    const put = `${BREAK}${TAB.repeat(item.level)}${markerText(nextOf(item.marker))} `;
    const next = edited(words, to, to, [{ from, to, text: put }], [first, first + 1]);
    return { ...next, change: 'continued' };
  },

  /**
   * ⇥ (`by` 1) or ⇧⇥ (`by` -1) with the selection `start` to `end`: each list item it touches a level in or out; null
   * where it touches none, so ⇥ leaves the box.
   */
  indent: (words: BoxText, start: number, end: number, by: 1 | -1): ListEdit | null => {
    const plain = BoxText.plain(words);
    const paragraphs = paragraphsOf(plain);
    const [first, last] = touchedBy(paragraphs, start, end);
    const items = paragraphs.slice(first, last + 1).map((each) => itemOf(plain, each));
    if (items.every((item) => !item)) return null;
    const splices: Splice[] = [];
    for (const item of items) {
      if (!item) continue;
      const level = item.level + by;
      if (level < 0 || level >= PDF_TEXT_LIST_LEVELS) continue;
      splices.push(
        by === 1
          ? { from: item.start, to: item.start, text: TAB }
          : { from: item.start, to: item.start + 1, text: '' },
      );
      // An item moved to another level counts on there, or starts at 1.
      if (item.marker.kind === 'number' && item.marker.value !== 1)
        splices.push({
          from: item.markerStart,
          to: item.textStart - 1,
          text: markerText({ ...item.marker, value: 1 }),
        });
    }
    if (splices.length === 0) return { words, start, end, changed: false };
    return edited(words, start, end, splices, [first, last]);
  },

  /** Format > List: the paragraphs the selection touches made bulleted, numbered or none. */
  set: (words: BoxText, start: number, end: number, kind: ListKind): ListEdit => {
    const plain = BoxText.plain(words);
    const paragraphs = paragraphsOf(plain);
    const [first, last] = touchedBy(paragraphs, start, end);
    const splices: Splice[] = [];
    for (const paragraph of paragraphs.slice(first, last + 1)) {
      const item = itemOf(plain, paragraph);
      if (kind === 'none') {
        if (item) splices.push({ from: item.start, to: item.textStart, text: '' });
        continue;
      }
      if (item && (kind === 'bulleted') === (item.marker.kind === 'bullet')) continue;
      const marker = markerText(kind === 'bulleted' ? FIRST_BULLET : FIRST_NUMBER);
      if (item) splices.push({ from: item.markerStart, to: item.textStart - 1, text: marker });
      else {
        let at = paragraph.start;
        while (at < paragraph.end && plain[at] === TAB) at += 1;
        splices.push({ from: at, to: at, text: `${marker} ` });
      }
    }
    return edited(words, start, end, splices, [first, last]);
  },

  /** The kind every paragraph the selection touches holds: none where none is an item, null where they mix. */
  kindOf: (words: BoxText, start: number, end: number): ListKind | null => {
    const plain = BoxText.plain(words);
    const paragraphs = paragraphsOf(plain);
    const [first, last] = touchedBy(paragraphs, start, end);
    const kinds = new Set(
      paragraphs.slice(first, last + 1).map((each): ListKind => {
        const item = itemOf(plain, each);
        return !item ? 'none' : item.marker.kind === 'bullet' ? 'bulleted' : 'numbered';
      }),
    );
    return kinds.size === 1 ? [...kinds][0]! : null;
  },
} as const;
