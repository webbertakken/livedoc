// Text the accessible tree reads, each unit traced to the unit of the page's text it came from
// (docs/specs/035-pdf-documents/accessibility.md "The accessible tree"): the tree joins the page's text as Copy joins
// it, so what the canvas selects and finds, as spans of the page's text, can be marked where it lies in the tree.
// Pure: strings and numbers only.
import type { TextSpan } from './text-range';

/** A text and, for each of its units, the page's unit it came from, or `TracedText.JOINED`. */
export type TracedText = { readonly text: string; readonly origins: Int32Array };

/** What the tree marks a run as (accessibility.md "The accessible tree"). */
export type TextMarking = 'selected' | 'current' | 'found';

/** The page's text selected and found, as spans of it. */
export type TextMarks = {
  readonly selected: readonly TextSpan[];
  readonly found: readonly TextSpan[];
  readonly current: readonly TextSpan[];
};

/** A run of a traced text, marked or not. */
export type MarkedRun = { readonly text: string; readonly marking: TextMarking | null };

// A page unit's marking, by its place: 0 for none. The selection is laid last, so it wins where they overlap.
const MARKINGS: readonly (TextMarking | null)[] = [null, 'found', 'current', 'selected'];

const JOINED = -1;
const isSpace = (unit: string): boolean => /\s/.test(unit);

function sliced(traced: TracedText, start: number, end: number): TracedText {
  return { text: traced.text.slice(start, end), origins: traced.origins.slice(start, end) };
}

export const TracedText = {
  /** The origin of a unit LiveDoc wrote itself: a joint between lines, a collapsed space, replacement text. */
  JOINED,
  /** Text with no page units behind it. */
  written: (text: string): TracedText => ({
    text,
    origins: new Int32Array(text.length).fill(JOINED),
  }),
  /** Parts joined end to end. */
  concat: (parts: readonly TracedText[]): TracedText => {
    const origins = new Int32Array(parts.reduce((sum, part) => sum + part.text.length, 0));
    let at = 0;
    for (const part of parts) {
      origins.set(part.origins, at);
      at += part.text.length;
    }
    return { text: parts.map((part) => part.text).join(''), origins };
  },
  /** Without the spaces at either end. */
  trim: (traced: TracedText): TracedText => {
    const { text } = traced;
    let [start, end] = [0, text.length];
    while (start < end && isSpace(text[start]!)) start += 1;
    while (end > start && isSpace(text[end - 1]!)) end -= 1;
    return sliced(traced, start, end);
  },
  /** Every run of spaces one space, traced to the first unit of the run the page holds. */
  collapseSpaces: (traced: TracedText): TracedText => {
    const units: string[] = [];
    const origins: number[] = [];
    const { text } = traced;
    for (let at = 0; at < text.length;) {
      if (!isSpace(text[at]!)) {
        units.push(text[at]!);
        origins.push(traced.origins[at]!);
        at += 1;
        continue;
      }
      let origin = JOINED;
      for (; at < text.length && isSpace(text[at]!); at += 1) {
        if (origin === JOINED) origin = traced.origins[at]!;
      }
      units.push(' ');
      origins.push(origin);
    }
    return { text: units.join(''), origins: Int32Array.from(origins) };
  },
  /** The parts between each `separator` unit. */
  split: (traced: TracedText, separator: string): TracedText[] => {
    const parts: TracedText[] = [];
    let start = 0;
    for (let at = 0; at <= traced.text.length; at += 1) {
      if (at < traced.text.length && traced.text[at] !== separator) continue;
      parts.push(sliced(traced, start, at));
      start = at + 1;
    }
    return parts;
  },
  /** Traced one step further: through `origins`, from the text it was read from to the text that was read. */
  through: (traced: TracedText, origins: Int32Array): TracedText => ({
    text: traced.text,
    origins: traced.origins.map((origin) => (origin < 0 ? JOINED : (origins[origin] ?? JOINED))),
  }),
  /**
   * The runs of a traced text by what `layer` marks (`TextMarks.layer`). A unit LiveDoc wrote is marked where the
   * nearest units of the page either side of it are marked alike, so a joint inside a selection is selected.
   */
  runs: (traced: TracedText, layer: Uint8Array): MarkedRun[] => {
    const { text, origins } = traced;
    const marks = new Uint8Array(text.length);
    for (let at = 0; at < text.length; at += 1) {
      const origin = origins[at]!;
      if (origin >= 0) marks[at] = layer[origin] ?? 0;
    }
    for (let at = 0; at < text.length;) {
      if (origins[at]! >= 0) {
        at += 1;
        continue;
      }
      let end = at;
      while (end < text.length && origins[end]! < 0) end += 1;
      const [before, after] = [marks[at - 1] ?? 0, marks[end] ?? 0];
      if (at > 0 && end < text.length && before === after) marks.fill(before, at, end);
      at = end;
    }
    const runs: MarkedRun[] = [];
    for (let at = 0; at < text.length;) {
      let end = at + 1;
      while (end < text.length && marks[end] === marks[at]) end += 1;
      runs.push({ text: text.slice(at, end), marking: MARKINGS[marks[at]!]! });
      at = end;
    }
    return runs;
  },
} as const;

export const TextMarks = {
  NONE: { selected: [], found: [], current: [] } as TextMarks,
  /** Whether nothing is marked. */
  empty: (marks: TextMarks): boolean =>
    marks.selected.length + marks.found.length + marks.current.length === 0,
  /** Each of `length` page units' marking, for `TracedText.runs`: the selection over the current match over a match. */
  layer: (marks: TextMarks, length: number): Uint8Array => {
    const layer = new Uint8Array(length);
    const lay = (spans: readonly TextSpan[], value: number) => {
      for (const [start, end] of spans)
        layer.fill(value, Math.max(0, start), Math.min(length, end));
    };
    lay(marks.found, 1);
    lay(marks.current, 2);
    lay(marks.selected, 3);
    return layer;
  },
} as const;
