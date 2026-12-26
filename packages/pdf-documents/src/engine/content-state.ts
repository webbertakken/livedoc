// The graphics state a content stream is read in (ISO 32000-1, 8.4), as far as what it draws under a redaction asks:
// where it draws, what it paints with, what its text is set in, and what it has said of all else, so a form's content
// laid on a page of its own can say again what the form would have been drawn with (redaction-asides.ts).
import { PdfDict, PdfName, PdfNumber, type PdfObject } from '@libpdf/core';
import type { PageMatrix } from '../engine-contract';
import type { Box } from '../mark';
import { EVERYWHERE } from '../redaction-boxes';
import { cm } from './whole-states';
import { IDENTITY } from './object-matrix';
import type { StreamResources } from './stream-resources';

/** The pattern a colour paints with. */
export type ColourPattern = {
  readonly name: string;
  readonly value: PdfObject;
  readonly dict: PdfDict;
  /** The operands before its name, a colour for a pattern that has none, and the operator. */
  readonly operands: string;
  readonly word: string;
};

/** A colour as far as it paints with a pattern. */
export type Colour = {
  readonly pattern: ColourPattern | null;
  /** The pattern the content written so far has said, where a pattern is said only as it paints. */
  readonly said: PdfObject | null;
};

export const PLAIN: Colour = { pattern: null, said: null };

/** One thing said of the state: the operator as it is said again, naming what it names by the name given. */
export type Said = {
  readonly as: (name: string) => string;
  /** What it names among the resources; null where it names nothing there. */
  readonly names: {
    readonly category: string;
    readonly value: PdfObject;
    readonly known: string;
  } | null;
};

export type TextState = {
  readonly font: PdfDict | null;
  readonly size: number;
  readonly charSpace: number;
  readonly wordSpace: number;
  /** The horizontal scale, 1 for none. */
  readonly scale: number;
  readonly leading: number;
  readonly rise: number;
};

export type ContentState = {
  readonly matrix: PageMatrix;
  /** The bounds of what it is clipped to; null for no clip. */
  readonly clip: Box | null;
  /** The boxes known to show whole within the clip; none where that is not plain to see. */
  readonly open: readonly Box[];
  readonly lineWidth: number;
  readonly fill: Colour;
  readonly stroke: Colour;
  readonly text: TextState;
  readonly said: ReadonlyMap<SaidKey, Said>;
  /** What the graphics states named so far set, the last of each. */
  readonly entries: ReadonlyMap<string, PdfObject>;
};

/** What is said of a state, in the order it is said again: a colour's space before the colour. */
const SAID_KEYS = [
  ...['w', 'J', 'j', 'd', 'M', 'ri', 'i'],
  ...['fillSpace', 'fill', 'strokeSpace', 'stroke'],
  ...['Tf', 'Tc', 'Tw', 'Tz', 'TL', 'Ts', 'Tr'],
] as const;
export type SaidKey = (typeof SAID_KEYS)[number];

/** What a transparency group starts afresh (ISO 32000-1, 11.6.6), and what stands by its own content alone. */
const GROUP_KEYS = ['CA', 'ca', 'BM', 'AIS'] as const;
const NEVER_SAID = ['SMask', 'Type'] as const;

const FIRST_TEXT: TextState = {
  font: null,
  size: 0,
  charSpace: 0,
  wordSpace: 0,
  scale: 1,
  leading: 0,
  rise: 0,
};

export const ContentState = {
  /** The state content starts in, drawn under `matrix`. */
  first: (matrix: PageMatrix = IDENTITY, clip: Box | null = null): ContentState => ({
    matrix,
    clip,
    open: clip === null ? [EVERYWHERE] : [],
    lineWidth: 1,
    fill: PLAIN,
    stroke: PLAIN,
    text: FIRST_TEXT,
    said: new Map(),
    entries: new Map(),
  }),

  /** `state` with one thing said, and what it says again of others no longer. */
  saying: (
    state: ContentState,
    key: SaidKey,
    said: Said,
    instead: readonly SaidKey[] = [],
  ): ContentState => {
    const all = new Map(state.said);
    for (const each of instead) all.delete(each);
    all.set(key, said);
    return { ...state, said: all };
  },

  /** `state` with what a graphics state sets. */
  setting: (state: ContentState, set: PdfDict): ContentState => {
    const entries = new Map(state.entries);
    for (const [key, value] of set) entries.set(key.value, value);
    const said = new Map(state.said);
    for (const [key, operator] of [
      ['LW', 'w'],
      ['LC', 'J'],
      ['LJ', 'j'],
      ['D', 'd'],
      ['ML', 'M'],
      ['RI', 'ri'],
      ['FL', 'i'],
      ['Font', 'Tf'],
    ] as const)
      if (set.has(key)) said.delete(operator);
    const width = set.get('LW');
    return {
      ...state,
      entries,
      said,
      lineWidth: width instanceof PdfNumber ? width.value : state.lineWidth,
    };
  },

  /** The operators that set `state` again, for content drawn from `resources`; `group`: for a transparency group's. */
  saidAgain: (state: ContentState, group: boolean, resources: StreamResources): string => {
    const set = PdfDict.of({ Type: PdfName.of('ExtGState') });
    const dropped: readonly string[] = [...NEVER_SAID, ...(group ? GROUP_KEYS : [])];
    for (const [key, value] of state.entries) if (!dropped.includes(key)) set.set(key, value);
    const states = set.size > 1 ? [`/${resources.named('ExtGState', set)} gs`] : [];
    return [
      cm(state.matrix),
      ...states,
      ...SAID_KEYS.flatMap((key) => {
        const said = state.said.get(key);
        if (!said) return [];
        const { names } = said;
        return [said.as(names ? resources.named(names.category, names.value, names.known) : '')];
      }),
    ].join('\n');
  },
} as const;

/** A state after an operator that sets one number of it. */
export function plainlySet(state: ContentState, word: string, value: number): ContentState {
  if (word === 'w') return { ...state, lineWidth: value };
  const text: Partial<Record<string, Partial<ContentState['text']>>> = {
    Tc: { charSpace: value },
    Tw: { wordSpace: value },
    Tz: { scale: value / 100 },
    TL: { leading: value },
    Ts: { rise: value },
  };
  return text[word] ? { ...state, text: { ...state.text, ...text[word] } } : state;
}
