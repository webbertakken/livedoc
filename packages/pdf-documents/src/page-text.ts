// A page's text as the file orders it (docs/specs/035-pdf-documents/opening.md "What is read": Text): the characters,
// each with its box on the page, for selection, find, copy, search and the accessible tree. Text is text: a string
// and numbers, never markup.

export type PageText = {
  /** The characters in the file's own order. */
  readonly text: string;
  /**
   * A box for every unit of `text`, four numbers each, in page space: left, bottom, right, top. A character the
   * reader adds itself (the break at a line's end) has an empty box.
   */
  readonly boxes: Float32Array;
  /** Where in `text` a font mapped no character: what shows there is a guess. */
  readonly unmapped: readonly number[];
  /** Whether the page holds more text than was read (`PDF_PAGE_TEXT_MAX_CHARS`). */
  readonly cut: boolean;
  /**
   * For every unit of `text`, the marked content its character is drawn in: its id, `PageText.UNMARKED` or
   * `PageText.ARTIFACT`. Null where the file is untagged.
   */
  readonly marked: Int32Array | null;
};

export type CharacterBox = {
  readonly left: number;
  readonly bottom: number;
  readonly right: number;
  readonly top: number;
};

const REPLACEMENT = '\uFFFD';

/** What the accessible tree says for a run of text whose font maps no characters (accessibility.md). */
export const UNREADABLE_TEXT = 'unreadable text';

const isSpace = (unit: string | undefined): boolean => unit !== undefined && /\s/.test(unit);
const isHighSurrogate = (code: number): boolean => code >= 0xd800 && code <= 0xdbff;

const characterOf = (code: number): string =>
  code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
    ? String.fromCodePoint(code)
    : REPLACEMENT;

export const PageText = {
  /**
   * The text of characters as a reader hands them over: one code point each, four numbers of box each. `unmapped`
   * counts in characters, and is answered in units of the text.
   */
  of: (
    codes: ArrayLike<number>,
    boxes: ArrayLike<number>,
    {
      unmapped = [],
      cut = false,
      marked = null,
    }: { unmapped?: readonly number[]; cut?: boolean; marked?: ArrayLike<number> | null } = {},
  ): PageText => {
    const parts: string[] = [];
    const starts: number[] = [];
    let units = 0;
    for (let at = 0; at < codes.length; at += 1) {
      const character = characterOf(codes[at]!);
      parts.push(character);
      starts.push(units);
      units += character.length;
    }
    const spread = new Float32Array(units * 4);
    for (let at = 0; at < codes.length; at += 1) {
      for (let unit = starts[at]!; unit < starts[at]! + parts[at]!.length; unit += 1) {
        for (let side = 0; side < 4; side += 1) spread[unit * 4 + side] = boxes[at * 4 + side] ?? 0;
      }
    }
    const marks = marked ? new Int32Array(units) : null;
    if (marks && marked) {
      for (let at = 0; at < codes.length; at += 1) {
        marks.fill(marked[at]!, starts[at], starts[at]! + parts[at]!.length);
      }
    }
    return {
      text: parts.join(''),
      boxes: spread,
      unmapped: unmapped.flatMap((at) => (at < starts.length ? [starts[at]!] : [])),
      cut,
      marked: marks,
    };
  },
  /**
   * The page as the accessible tree reads it (accessibility.md "The accessible tree"): each run of text whose font maps
   * no characters, with the space inside it, is `UNREADABLE_TEXT` once, never the guess that shows there. The words
   * take the run's first box and marked content, so tags and paragraphs read them where the run was.
   */
  readAloud: (page: PageText): PageText => PageText.readAloudTraced(page).page,
  /** `readAloud`, and for each of its units the unit of `page` it came from. */
  readAloudTraced: (page: PageText): { page: PageText; origins: Int32Array } => {
    if (page.unmapped.length === 0) {
      return { page, origins: Int32Array.from({ length: page.text.length }, (_, at) => at) };
    }
    const { text } = page;
    const garbled = new Uint8Array(text.length);
    for (const at of page.unmapped) {
      garbled[at] = 1;
      if (isHighSurrogate(text.charCodeAt(at)) && at + 1 < text.length) garbled[at + 1] = 1;
    }
    const units: string[] = [];
    const boxes: number[] = [];
    const marks: number[] = [];
    const origins: number[] = [];
    // A space set between the words and the text beside them has no unit of the page behind it.
    const push = (unit: string, from: number, origin = from) => {
      units.push(unit);
      origins.push(origin);
      for (let side = 0; side < 4; side += 1) boxes.push(page.boxes[from * 4 + side] ?? 0);
      marks.push(page.marked?.[from] ?? PageText.UNMARKED);
    };
    let at = 0;
    while (at < text.length) {
      if (!garbled[at]) {
        push(text[at]!, at);
        at += 1;
        continue;
      }
      let end = at + 1;
      for (let next = at + 1; next < text.length; next += 1) {
        if (garbled[next]) end = next + 1;
        else if (!isSpace(text[next])) break;
      }
      const before = at > 0 && !isSpace(text[at - 1]);
      const after = end < text.length && !isSpace(text[end]);
      if (before) push(' ', at, -1);
      for (const unit of UNREADABLE_TEXT) push(unit, at);
      if (after) push(' ', at, -1);
      at = end;
    }
    return {
      page: {
        text: units.join(''),
        boxes: new Float32Array(boxes),
        unmapped: [],
        cut: page.cut,
        marked: page.marked ? new Int32Array(marks) : null,
      },
      origins: Int32Array.from(origins),
    };
  },
  /** A unit drawn in no marked content, or the reader's own. */
  UNMARKED: -1,
  /** A unit drawn as an artifact: a page number, a running header, nothing the page's content reads. */
  ARTIFACT: -2,
  /**
   * The text whose characters' middles lie in `box` (`[left, bottom, right, top]`), in the file's order: what a
   * redaction over an area will remove (redaction-and-protection.md "A redaction mark"). A character the reader adds
   * (a line's break, a space) is kept between two inside, as one space; runs of space are one.
   */
  within: (page: PageText, [left, bottom, right, top]: readonly number[]): string => {
    let text = '';
    let gap = false;
    for (let at = 0; at < page.text.length; at += 1) {
      const [l, b, r, t] = page.boxes.subarray(at * 4, at * 4 + 4) as unknown as number[];
      const x = (l! + r!) / 2;
      const y = (b! + t!) / 2;
      const empty = l === r && b === t;
      const inside = !empty && x >= left! && x <= right! && y >= bottom! && y <= top!;
      const character = page.text[at]!;
      if (!inside || /\s/.test(character)) {
        gap = text !== '';
        continue;
      }
      if (gap) text += ' ';
      gap = false;
      text += character;
    }
    return text;
  },
  /** Whether `point` lies in the box of any character of the page (redaction-and-protection.md "Marking"). */
  covers: (page: PageText, { x, y }: { readonly x: number; readonly y: number }): boolean => {
    for (let at = 0; at < page.text.length; at += 1) {
      const [l, b, r, t] = page.boxes.subarray(at * 4, at * 4 + 4) as unknown as number[];
      if (x >= l! && x <= r! && y >= b! && y <= t! && (l !== r || b !== t)) return true;
    }
    return false;
  },
  /** The box of the unit at `index` of the text, or null past its end. */
  boxAt: (page: PageText, index: number): CharacterBox | null => {
    if (!Number.isInteger(index) || index < 0 || index >= page.text.length) return null;
    // Read in place: a page's text is read box by box, so no view or iterator is made for one.
    const at = index * 4;
    const { boxes } = page;
    return { left: boxes[at]!, bottom: boxes[at + 1]!, right: boxes[at + 2]!, top: boxes[at + 3]! };
  },
} as const;
