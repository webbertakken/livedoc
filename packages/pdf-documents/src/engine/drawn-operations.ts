// Which operators of a content stream draw which of the reader's objects (docs/specs/035-pdf-documents/
// redaction-and-protection.md "What each row reads and removes"): the reader makes one object of each text shown, path
// painted, shading, picture and form, in the order they are drawn, so the two are matched in that order. An object is
// then taken out of the content by its own operators, and all else of it stays byte for byte. Pure: bytes in, bytes out.
import { shownIn, withoutEntries } from './content-operands';
import { operationsOf, ReplacedContent, written } from './content-operations';

/** Where operators of a content stream start and end. */
type Stands = { readonly from: number; readonly to: number };

export type DrawnKind = 'text' | 'path' | 'picture' | 'form' | 'shading';

/** What text is set in: its font by its name, and its size and spacing as the operators set them. */
export type TextSetting = {
  /** Null where the content does not say it by name. */
  readonly font: string | null;
  readonly size: number;
  readonly character: number;
  readonly word: number;
};

/** One object a content stream draws, and the operators that draw it. */
export type Drawn = {
  readonly kind: DrawnKind;
  /** Where the operator that draws it stands, an inline picture's data with it. */
  readonly from: number;
  readonly to: number;
  /** Where each operator that builds the path it paints stands. */
  readonly built: readonly Stands[];
  /** The operator that draws it. */
  readonly word: string;
  readonly operands: string;
  /** The name it draws by: a picture's, a form's or a shading's in the resources; empty where it has none. */
  readonly name: string;
  /** Whether the path it paints clips what follows too. */
  readonly clips: boolean;
  /** Text that starts where the text before it in its line ended, by that text's place among the objects. */
  readonly follows: number | null;
  /** What it is moved by before it starts, as its own operator adjusts it, and as others since the text before it do. */
  readonly lead: number;
  readonly apart: number;
  /** What a text is set in; null for all else. */
  readonly setting: TextSetting | null;
  /** The marked content it stands in, outermost first: where each mark is said, and what it says. */
  readonly marks: readonly Mark[];
};

type Mark = Stands & { readonly operands: string };

/** What marked content says to be read in its place (ISO 32000-2, 14.9). */
const READ_IN_PLACE: ReadonlySet<string> = new Set(['ActualText', 'Alt', 'E']);

const FIRST_SETTING: TextSetting = { font: null, size: 0, character: 0, word: 0 };

/** What a name of the resources draws; null where the reader makes no object of it. */
export type NamedKind = (category: 'XObject' | 'Shading', name: string) => DrawnKind | null;

const BUILDS: ReadonlySet<string> = new Set(['m', 'l', 'c', 'v', 'y', 're', 'h']);
const PAINTS: ReadonlySet<string> = new Set(['f', 'F', 'f*', 'B', 'B*', 'b', 'b*', 'S', 's']);
const SHOWS: ReadonlySet<string> = new Set(['Tj', 'TJ', "'", '"']);
/** Those that set where the next text starts, whatever was shown before it. */
const PLACES: ReadonlySet<string> = new Set(['BT', 'Td', 'TD', 'Tm', 'T*', "'", '"']);
const WORDS: ReadonlySet<string> = new Set([
  ...BUILDS,
  ...PAINTS,
  ...SHOWS,
  ...PLACES,
  ...['n', 'W', 'W*', 'Do', 'sh', 'BI', 'ID', 'EI'],
  ...['q', 'Q', 'gs', 'Tf', 'Tc', 'Tw', 'BMC', 'BDC', 'EMC'],
]);

const lastNumber = (operands: string): number => Number(/[-+.\d]+$/.exec(operands)?.[0] ?? 0) || 0;

/** The numbers operands start with. */
const numbersFirst = (operands: string): number[] =>
  /^[-+.\d\s]*/.exec(operands)![0].trim().split(/\s+/).filter(Boolean).map(Number);

/** What a text operator shows, in order; the numbers only one that adjusts its text by them takes so. */
export const shownBy = ({
  word,
  operands,
}: Pick<Drawn, 'word' | 'operands'>): (readonly number[] | number)[] =>
  shownIn(operands).filter((each) => word === 'TJ' || typeof each !== 'number');

/** Every object a content stream draws, in the order the reader makes them. */
export function drawnIn(content: Uint8Array, kindOf: NamedKind): Drawn[] {
  const drawn: Drawn[] = [];
  /** The path being built: its operators, how many points it has, and whether the last only moved. */
  let path: { built: Stands[]; points: number; moved: boolean } | null = null;
  let clips = false;
  let picture = 0;
  /** The text the next one starts behind; null where its place is set. */
  let before: number | null = null;
  let apart = 0;
  let setting = FIRST_SETTING;
  let marks: readonly Mark[] = [];
  const saved: TextSetting[] = [];
  const put = (made: Pick<Drawn, 'kind' | 'from' | 'to' | 'word'> & Partial<Drawn>): void => {
    drawn.push({
      operands: '',
      name: '',
      clips: false,
      follows: null,
      built: [],
      setting: null,
      lead: 0,
      apart: 0,
      marks,
      ...made,
    });
  };
  for (const { word, from, to, operands, names } of operationsOf(content, WORDS)) {
    if (PLACES.has(word)) {
      before = null;
      apart = 0;
    }
    if (word === 'BMC' || word === 'BDC') marks = [...marks, { from, to, operands }];
    else if (word === 'EMC') marks = marks.slice(0, -1);
    else if (word === 'q') saved.push(setting);
    else if (word === 'Q') setting = saved.pop() ?? setting;
    else if (word === 'Tf')
      setting = { ...setting, font: names[0] ?? null, size: lastNumber(operands) };
    else if (word === 'Tc') setting = { ...setting, character: lastNumber(operands) };
    else if (word === 'Tw') setting = { ...setting, word: lastNumber(operands) };
    // A graphics state may set the font by itself, which no name says.
    else if (word === 'gs') setting = { ...setting, font: null };
    else if (BUILDS.has(word)) {
      path ??= { built: [], points: 0, moved: false };
      path.built.push({ from, to });
      if (word === 're') path.points += 5;
      else if (word === 'm') path.points += path.moved ? 0 : 1;
      else path.points += word === 'l' ? 1 : word === 'h' ? 0 : 3;
      path.moved = word === 'm';
    } else if (word === 'W' || word === 'W*') clips = true;
    else if (PAINTS.has(word) || word === 'n') {
      // A path of one point is no object of the reader's.
      if (path && path.points > 1 && word !== 'n')
        put({ kind: 'path', from, to, word, clips, built: path.built });
      path = null;
      clips = false;
    } else if (SHOWS.has(word)) {
      if (word === '"') {
        const [between = 0, character = 0] = numbersFirst(operands);
        setting = { ...setting, word: between, character };
      }
      const shown = shownBy({ word, operands });
      const first = shown.findIndex((each) => typeof each !== 'number' && each.length > 0);
      const lead = shown
        .slice(0, first < 0 ? undefined : first)
        .reduce<number>((sum, each) => (typeof each === 'number' ? sum + each : sum), 0);
      if (first < 0) {
        apart += lead;
        continue;
      }
      put({ kind: 'text', from, to, word, operands, follows: before, setting, lead, apart });
      apart = 0;
      before = drawn.length - 1;
    } else if (word === 'Do' || word === 'sh') {
      const name = names.at(-1) ?? '';
      const kind = kindOf(word === 'Do' ? 'XObject' : 'Shading', name);
      if (kind) put({ kind, from, to, word, name });
    } else if (word === 'BI') picture = from;
    else if (word === 'EI') put({ kind: 'picture', from: picture, to, word });
  }
  return drawn;
}

/** What is taken of an object: all of it, or, of a text, those of its glyphs, by their places in what it shows. */
export type Taken = 'whole' | ReadonlySet<number>;

/** How a text shows its glyphs, for some to be left out of it (glyph-places.ts). */
export type GlyphsShown = {
  /** What it shows in order: a glyph by its code's bytes and how far it carries what follows, or an adjustment. */
  readonly items: readonly (GlyphShown | number)[];
};
export type GlyphShown = {
  readonly code: readonly number[];
  /** In thousandths of its size, its spacing with it: an adjustment of as much the other way stands in for it. */
  readonly advance: number;
};

/** What a text operator says before it shows its text, and goes on saying where the text is taken. */
function saidFirst({ word, operands }: Drawn): string {
  if (word === "'") return 'T* ';
  if (word !== '"') return '';
  const [between = 0, character = 0] = numbersFirst(operands);
  return `${written(between)} Tw ${written(character)} Tc T* `;
}

const hex = (codes: readonly number[]): string =>
  codes.map((code) => code.toString(16).padStart(2, '0')).join('');

/** A text shown without some of its glyphs, all else of it where it stood. */
function withoutGlyphs(drawn: Drawn, { items }: GlyphsShown, gone: ReadonlySet<number>): string {
  const parts: string[] = [];
  let codes: number[] = [];
  let shift = 0;
  let glyph = 0;
  const said = () => {
    if (codes.length > 0) parts.push(`<${hex(codes)}>`);
    codes = [];
  };
  const moved = () => {
    if (shift !== 0) parts.push(written(shift));
    shift = 0;
  };
  for (const item of items) {
    if (typeof item !== 'number' && !gone.has(glyph)) {
      moved();
      codes.push(...item.code);
    } else {
      said();
      shift += typeof item === 'number' ? item : -item.advance;
    }
    if (typeof item !== 'number') glyph += 1;
  }
  said();
  moved();
  return `${saidFirst(drawn)}[${parts.join(' ')}] TJ`;
}

/** What stands in for objects taken out of a content stream, where something of it must go on being said. */
export type StandIns = {
  /** How a text shows its glyphs; null where that is not known, and none of them is asked for. */
  readonly glyphs: (at: number) => GlyphsShown | null;
  /** How far, in thousandths of its size, text `at` starts from where text `from` did; null where it is not known. */
  readonly between: (from: number, at: number) => number | null;
};

/** `content` without the objects `taken` names, or null where one cannot be taken by itself. */
export function withoutDrawn(
  content: Uint8Array,
  drawn: readonly Drawn[],
  taken: ReadonlyMap<number, Taken>,
  { glyphs, between }: StandIns,
): Uint8Array | null {
  const cuts: { from: number; to: number; text: string }[] = [];
  for (const [at, how] of taken) {
    const each = drawn[at]!;
    if (each.kind === 'path') {
      // A path that clips goes on clipping: it is painted no more.
      cuts.push({ from: each.from, to: each.to, text: each.clips ? 'n' : '' });
      if (!each.clips) cuts.push(...each.built.map((stands) => ({ ...stands, text: '' })));
    } else if (how !== 'whole') {
      const shown = glyphs(at);
      if (!shown) return null;
      cuts.push({ from: each.from, to: each.to, text: withoutGlyphs(each, shown, how) });
    } else if (each.kind === 'text')
      cuts.push({ from: each.from, to: each.to, text: saidFirst(each) });
    else cuts.push({ from: each.from, to: each.to, text: '' });
  }
  // What is read in place of a text taken, whole or in part, says it again: the text left is read as it is.
  const said = new Set([...taken.keys()].flatMap((at) => drawn[at]!.marks));
  for (const { from, to, operands } of said) {
    const left = withoutEntries(operands, READ_IN_PLACE);
    if (left !== operands) cuts.push({ from, to, text: `${left} BDC` });
  }
  // The first text kept after some taken starts where it did.
  for (const [at, each] of drawn.entries()) {
    if (each.follows === null || taken.get(at) === 'whole') continue;
    let first = at;
    let apart = 0;
    while (drawn[first]!.follows !== null && taken.get(drawn[first]!.follows!) === 'whole') {
      apart += drawn[first]!.apart;
      first = drawn[first]!.follows!;
    }
    if (first === at) continue;
    const moved = between(first, at);
    if (moved === null) return null;
    const size = each.setting!.size || 1;
    const shift =
      moved + (drawn[first]!.lead * drawn[first]!.setting!.size) / size - each.lead - apart;
    cuts.push({ from: each.from, to: each.from, text: `[${written(shift)}] TJ ` });
  }
  const replaced = new ReplacedContent(content);
  for (const { text, ...stands } of cuts.toSorted((a, b) => a.from - b.from || a.to - b.to))
    replaced.put(stands, text);
  return replaced.bytes();
}
