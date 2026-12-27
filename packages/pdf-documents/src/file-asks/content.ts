// What a run of content draws (ISO 32000-1, 7.8.2), counted in one pass over its bytes: how often each form, picture,
// pattern, shading and Type 3 glyph is drawn, and how much of it under each soft mask
// (docs/specs/035-pdf-documents/performance.md "What a file asks for").
import { KIND, REGULAR, ValueReader, type Dict } from './values';

/** What a name of the content's resources stands for, as `Drawing` counts it; null where it is nothing that counts. */
export type ContentNames<T> = {
  readonly drawn: (name: string) => T | null;
  readonly glyphs: (font: string) => T | null;
  readonly pattern: (name: string) => T | null;
  readonly shading: (name: string) => T | null;
  /** The soft mask a graphics state sets: null where it sets none, undefined where it leaves the one before. */
  readonly mask: (state: string) => T | null | undefined;
  /** An inline picture's dictionary, as drawn once. */
  readonly inline: (picture: Dict) => void;
};

export type Drawing<T> = {
  readonly bytes: number;
  /** Everything painted here: paths, text, pictures, forms, shadings. */
  readonly paints: number;
  readonly drawn: ReadonlyMap<T, number>;
  /** Characters shown in each Type 3 font, or more. */
  readonly glyphs: ReadonlyMap<T, number>;
  /** Paints with each pattern as the colour. */
  readonly patterns: ReadonlyMap<T, number>;
  readonly shadings: ReadonlyMap<T, number>;
  /** By soft mask: what is painted here under it, and how often each form is. */
  readonly masked: ReadonlyMap<T, { paints: number; readonly drawn: Map<T, number> }>;
};

type State<T> = { font: T | null; fill: T | null; stroke: T | null; mask: T | null };

const SLASH = 0x2f;
const OPEN = 0x28;
const PERCENT = 0x25;
/** The longest operator (`BDC`) and one more, so a longer word is none. */
const OPERATOR_MAX = 3;
/** Graphics states kept by `q`; the engine keeps every one, so past it none is given back. */
const STATES_MAX = 10_000;

const code = (operator: string): number =>
  [...operator].reduce((sum, letter) => (sum << 8) | letter.charCodeAt(0), 0);

const DO = code('Do');
const GS = code('gs');
const SH = code('sh');
const TF = code('Tf');
const SAVE = code('q');
const RESTORE = code('Q');
const BEGIN_PICTURE = code('BI');
const PICTURE_DATA = code('ID');
const SHOWS = new Set(['Tj', 'TJ', "'", '"'].map(code));
const FILLS = new Set(['f', 'F', 'f*'].map(code));
const STROKES = new Set(['S', 's'].map(code));
const BOTH = new Set(['B', 'B*', 'b', 'b*'].map(code));
const FILL_PATTERN = code('scn');
const STROKE_PATTERN = code('SCN');
const FILL_COLOURS = new Set(['g', 'rg', 'k', 'sc', 'cs'].map(code));
const STROKE_COLOURS = new Set(['G', 'RG', 'K', 'SC', 'CS'].map(code));

/** A letter, or one of the two quotes that show text: every number is stepped over here. */
const mayBeOperator = (first: number): boolean => first >= 0x41 || first === 0x27 || first === 0x22;

const more = <T>(counts: Map<T, number>, key: T | null, times = 1): void => {
  if (key !== null) counts.set(key, (counts.get(key) ?? 0) + times);
};

/** Reads `runs` as one content, each run beginning a new word, as the engine puts a page's together. */
export function drawingOf<T>(runs: Iterable<Uint8Array>, names: ContentNames<T>): Drawing<T> {
  const drawn = new Map<T, number>();
  const glyphs = new Map<T, number>();
  const patterns = new Map<T, number>();
  const shadings = new Map<T, number>();
  const masked = new Map<T, { paints: number; drawn: Map<T, number> }>();
  const kept: State<T>[] = [];
  let state: State<T> = { font: null, fill: null, stroke: null, mask: null };
  let deeper = 0;
  let total = 0;
  let paints = 0;
  let name = '';
  // Where an inline picture's data ends is not known without unpacking it as the engine does. Past one, nothing is
  // stepped over and no state is given back: more is counted than is drawn, never less.
  let unsure = false;

  const paint = (form: T | null = null) => {
    paints += 1;
    if (state.mask === null) return;
    const under = masked.get(state.mask) ?? { paints: 0, drawn: new Map<T, number>() };
    masked.set(state.mask, under);
    if (form === null) under.paints += 1;
    else more(under.drawn, form);
  };

  for (const bytes of runs) {
    const { length } = bytes;
    total += length;
    let operandsFrom = 0;
    for (let at = 0; at < length;) {
      const byte = bytes[at]!;
      if (KIND[byte] !== REGULAR) {
        at += 1;
        if (byte === SLASH) {
          const reader = new ValueReader(bytes, at);
          name = reader.name();
          at = reader.at;
        } else if (byte === OPEN && !unsure) {
          const reader = new ValueReader(bytes, at);
          reader.skipString();
          at = reader.at;
        } else if (byte === PERCENT && !unsure)
          while (at < length && bytes[at] !== 10 && bytes[at] !== 13) at += 1;
        continue;
      }
      const start = at;
      let word = 0;
      while (at < length && KIND[bytes[at]!] === REGULAR) {
        word = (word << 8) | bytes[at]!;
        at += 1;
      }
      if (at - start > OPERATOR_MAX || !mayBeOperator(bytes[start]!)) continue;
      const operands = start - operandsFrom;
      if (word === DO) {
        const form = names.drawn(name);
        more(drawn, form);
        paint(form);
      } else if (SHOWS.has(word)) {
        more(glyphs, state.font, operands);
        more(patterns, state.fill);
        paint();
      } else if (FILLS.has(word) || STROKES.has(word) || BOTH.has(word)) {
        if (!STROKES.has(word)) more(patterns, state.fill);
        if (!FILLS.has(word)) more(patterns, state.stroke);
        paint();
      } else if (word === SH) {
        more(shadings, names.shading(name));
        paint();
      } else if (word === TF) state = { ...state, font: names.glyphs(name) };
      else if (word === GS) {
        const mask = names.mask(name);
        if (mask !== undefined && (mask !== null || !unsure)) state = { ...state, mask };
      } else if (word === FILL_PATTERN)
        state = { ...state, fill: name ? names.pattern(name) : null };
      else if (word === STROKE_PATTERN)
        state = { ...state, stroke: name ? names.pattern(name) : null };
      else if (FILL_COLOURS.has(word)) {
        if (state.fill !== null) state = { ...state, fill: null };
      } else if (STROKE_COLOURS.has(word)) {
        if (state.stroke !== null) state = { ...state, stroke: null };
      } else if (word === SAVE) {
        if (kept.length < STATES_MAX) kept.push(state);
        else deeper += 1;
      } else if (word === RESTORE) {
        if (deeper > 0) deeper -= 1;
        else if (!unsure) state = kept.pop() ?? state;
      } else if (word === BEGIN_PICTURE) {
        names.inline(inlinePicture(bytes, at));
        paint();
      } else if (word === PICTURE_DATA) unsure = true;
      else continue;
      operandsFrom = at;
      name = '';
    }
  }
  return { bytes: total, paints, drawn, glyphs, patterns, shadings, masked };
}

/** The entries of an inline picture whose `BI` ends at `at`, up to its data. */
function inlinePicture(bytes: Uint8Array, at: number): Dict {
  const reader = new ValueReader(bytes, at);
  const entries = new Map<string, ReturnType<ValueReader['value']>>();
  for (let most = 0; most < 32; most += 1) {
    reader.skipSpace();
    if (bytes[reader.at] !== SLASH) break;
    reader.at += 1;
    const key = reader.name();
    entries.set(LONG_NAMES[key] ?? key, reader.value());
  }
  return entries;
}

const LONG_NAMES: Readonly<Record<string, string>> = {
  W: 'Width',
  H: 'Height',
  BPC: 'BitsPerComponent',
  CS: 'ColorSpace',
};
