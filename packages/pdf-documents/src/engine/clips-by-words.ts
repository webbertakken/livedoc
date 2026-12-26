// Words what follows is clipped to (docs/specs/035-pdf-documents/saving.md "A page written anew"; ISO 32000-1, 9.3.6:
// the text rendering modes 4 to 7). The reader writes the words and not their clip. So before it opens the file the
// clip is made a soft mask, which it does write: a group that fills the sheet within the very clip, seen by all that
// the clip reached. A group's own content is never written anew; where it is to be, for a redaction that takes words
// out of it, the group draws the words themselves. A soft mask set beside the words is set within that group, and so is
// a clip set before. The words stay as they are, their own clip ended with them. Pure over the states a page names.
import type { PageMatrix } from '../engine-contract';
import type { Box } from '../mark';
import { PageView } from '../page-view';
import {
  numbersIn,
  operationsOf,
  ReplacedContent,
  written,
  type ContentOperation,
} from './content-operations';
import { IDENTITY } from './object-matrix';
import { showsIn } from './text-objects';
import { cm } from './whole-states';

/** How a mask shows where the words are: within their clip, or by drawing them. */
export type MaskedBy = 'clip' | 'words';

/** The states of a page's resources, as far as they say what is seen through a soft mask. */
export type MasksHeld = {
  /** Whether the state of a name sets a soft mask, or none in its place; null where it says nothing of one. */
  readonly maskOf: (name: string) => 'set' | 'none' | null;
  /** The name of a state that shows only where `content`, drawn within `bounds`, draws. */
  readonly seenWhere: (content: string, bounds: Box) => string;
};

const CLIPS: ReadonlySet<number> = new Set([4, 5, 6, 7]);
/** The mode words that clip stand in within a mask, and the one that draws nothing, for the others. */
const MASKED: Readonly<Record<MaskedBy, number>> = { clip: 7, words: 0 };
const UNDRAWN = 3;
/** What words are set in, in the order it is said again: it stands from one text object to the next. */
const TEXT_STATE: ReadonlySet<string> = new Set(['Tf', 'Tc', 'Tw', 'Tz', 'TL', 'Ts']);
/** What else a text object may set for what follows it. */
const DRAWING_STATE: ReadonlySet<string> = new Set([
  ...['g', 'rg', 'k', 'cs', 'sc', 'scn', 'G', 'RG', 'K', 'CS', 'SC', 'SCN'],
  ...['w', 'J', 'j', 'M', 'd', 'ri', 'i', 'gs'],
]);
/** What a mask is drawn without: a state may fade it, and marked content is the page's own. */
const LEFT_OUT: ReadonlySet<string> = new Set(['gs', 'BMC', 'BDC', 'EMC', 'MP', 'DP']);
const WORDS: ReadonlySet<string> = new Set([
  ...['q', 'Q', 'cm', 'BT', 'ET', 'Tr', 'TD', 'Tj', 'TJ', "'", '"'],
  ...[...TEXT_STATE, ...DRAWING_STATE, ...LEFT_OUT],
]);

/** A state the page is seen through, and the matrix it was set under. */
type SeenThrough = { readonly name: string; readonly matrix: PageMatrix };
/** The words of a clip as a mask's content, and the matrix they stand under. */
type Clip = { readonly words: string; readonly matrix: PageMatrix };
type State = {
  readonly matrix: PageMatrix;
  readonly text: ReadonlyMap<string, string>;
  readonly mode: number;
  readonly clips: readonly Clip[];
  readonly seen: SeenThrough | null;
};
/** A text object that clips, as it is read. */
type Clipping = {
  readonly from: number;
  readonly before: State;
  /** What of it a mask says otherwise: another mode, or nothing. */
  readonly otherwise: { readonly operation: ContentOperation; readonly mode: number | null }[];
  /** What it sets for what follows it, as it says it. */
  readonly sets: string[];
};

const FIRST: State = { matrix: IDENTITY, text: new Map(), mode: 0, clips: [], seen: null };

const textOf = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');

const saidText = ({ text }: State): string[] =>
  [...text].map(([word, operands]) => `${operands} ${word}`);

const isSame = (a: PageMatrix, b: PageMatrix): boolean => a.every((value, at) => value === b[at]);

/** A state's name set as it stands under its own matrix, by content that stands under another. */
function setUnder({ name, matrix }: SeenThrough, here: PageMatrix): string {
  const [back, away] = [PageView.undone(here), PageView.undone(matrix)];
  // Content under a matrix nothing undoes shows nothing, whatever it is seen through.
  if (isSame(matrix, here) || !back || !away) return `/${name} gs`;
  return `${cm(PageView.compose(matrix, back))} /${name} gs ${cm(PageView.compose(here, away))}`;
}

/** The bounds of the page's sheet as content under a matrix names them. */
function boundsUnder([left, bottom, right, top]: Box, matrix: PageMatrix): Box {
  const back = PageView.undone(matrix) ?? IDENTITY;
  const corners = [
    { x: left, y: bottom },
    { x: right, y: bottom },
    { x: right, y: top },
    { x: left, y: top },
  ].map((corner) => PageView.toView(back, corner));
  const [xs, ys] = [corners.map(({ x }) => x), corners.map(({ y }) => y)];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** What is seen through `outer` and every clip in turn. */
const through =
  (sheet: Box, held: MasksHeld, by: MaskedBy) =>
  (clips: readonly Clip[], outer: SeenThrough | null): SeenThrough | null =>
    clips.reduce<SeenThrough | null>((seen, { words, matrix }) => {
      const bounds = boundsUnder(sheet, matrix);
      const [left, bottom, right, top] = bounds.map(written);
      const fill = `${left} ${bottom} m ${right} ${bottom} l ${right} ${top} l ${left} ${top} l f`;
      const content = [
        ...(seen ? [setUnder(seen, matrix)] : []),
        words,
        ...(by === 'clip' ? [fill] : []),
      ];
      return { name: held.seenWhere(content.join('\n'), bounds), matrix };
    }, outer);

/**
 * `content` with each clip its words make a soft mask of them; null where no word clips, and where a soft mask is set
 * within a text object after one, which no mask can be put beside: the guards refuse that page. `sheet`: the page's.
 */
export function clipsByWords(
  content: Uint8Array,
  sheet: Box,
  held: MasksHeld,
  by: MaskedBy = 'clip',
): Uint8Array | null {
  const operations = [...operationsOf(content, WORDS)];
  if (!operations.some(({ word, operands }) => word === 'Tr' && CLIPS.has(Number(operands))))
    return null;
  const seenThrough = through(sheet, held, by);
  const maskedMode = (mode: number): string => `${CLIPS.has(mode) ? MASKED[by] : UNDRAWN} Tr`;
  const replaced = new ReplacedContent(content);
  let state = FIRST;
  const saved: State[] = [];
  let inText = false;
  let clipping: Clipping | null = null;

  /** Whether the text object whose operations start at `from` clips something: not where its state ends with it. */
  const clips = (from: number): boolean => {
    if (!showsIn(operations, from, state.mode, CLIPS)) return false;
    const end = operations.findIndex(({ word }, at) => at >= from && word === 'ET');
    const [close, next] = [operations[end], operations[end + 1]];
    return !(next?.word === 'Q' && textOf(content.subarray(close!.to, next.from)).trim() === '');
  };

  /** A text object that clips, ended: its clip made a mask, and all else it set said again. */
  const ended = ({ from, before, otherwise, sets }: Clipping, end: ContentOperation) => {
    const own = new ReplacedContent(content.subarray(from, end.to));
    for (const { operation, mode } of otherwise)
      own.put(
        { from: operation.from - from, to: operation.to - from },
        mode === null ? '' : maskedMode(mode),
      );
    const words = [...saidText(before), maskedMode(before.mode), textOf(own.bytes())].join('\n');
    const clip = { words, matrix: state.matrix };
    const seen = seenThrough([clip], state.seen)!;
    state = { ...state, clips: [...state.clips, clip], seen };
    const again = [...sets, ...saidText(state), `${state.mode} Tr`, `/${seen.name} gs`];
    replaced.put(end, `ET Q ${again.join(' ')}`);
  };

  for (const [at, operation] of operations.entries()) {
    const { word, operands, names } = operation;
    if (clipping) {
      if (word === 'Tr') clipping.otherwise.push({ operation, mode: Number(operands) });
      else if (LEFT_OUT.has(word)) clipping.otherwise.push({ operation, mode: null });
      if (DRAWING_STATE.has(word)) clipping.sets.push(`${operands} ${word}`);
    }
    if (word === 'q') saved.push(state);
    else if (word === 'Q') state = saved.pop() ?? state;
    else if (word === 'cm') {
      const own = numbersIn(operands);
      if (own?.length === 6)
        state = {
          ...state,
          matrix: PageView.compose(own as unknown as PageMatrix, state.matrix),
        };
    } else if (word === 'BT') {
      inText = true;
      if (!clips(at + 1)) continue;
      clipping = { from: operation.from, before: state, otherwise: [], sets: [] };
      replaced.put(operation, 'q BT');
    } else if (word === 'ET') {
      if (clipping) ended(clipping, operation);
      clipping = null;
      inText = false;
    } else if (word === 'Tr') state = { ...state, mode: Number(operands) };
    else if (word === 'TD') {
      const [, down = 0] = numbersIn(operands) ?? [];
      state = { ...state, text: new Map([...state.text, ['TL', written(-down)]]) };
    } else if (word === '"') {
      const [space = '0', letter = '0'] = operands.split(/\s+/);
      state = { ...state, text: new Map([...state.text, ['Tw', space], ['Tc', letter]]) };
    } else if (TEXT_STATE.has(word))
      state = { ...state, text: new Map([...state.text, [word, operands]]) };
    else if (word === 'gs') {
      const mask = held.maskOf(names[0] ?? '');
      if (mask === null) continue;
      if (inText && (clipping || state.clips.length > 0)) return null;
      const own = mask === 'set' ? { name: names[0]!, matrix: state.matrix } : null;
      const seen = seenThrough(state.clips, own);
      state = { ...state, seen };
      if (seen && state.clips.length > 0)
        replaced.put(operation, `${operands} gs ${setUnder(seen, state.matrix)}`);
    }
  }
  return replaced.changed ? replaced.bytes() : null;
}
