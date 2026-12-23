// Whole graphics states (docs/specs/035-pdf-documents/saving.md "A page written anew"). A page sets its graphics state
// piece by piece: one named state its opacity, the next its blending, an operator its miter limit. The reader writes
// each object with the states named last alone and forgets the ones before; it writes no miter limit and no rendering
// intent; it writes a line's width before the state that sets another; and it writes a soft mask by the page, not by the
// matrix it was set under. So each state a page names is made whole before the reader opens the file: a state of all
// that is in force there, what the reader writes as an operator said as one, set where the page's own matrix stands.
// Pure over the values the states hold.
import type { PageMatrix } from '../engine-contract';
import { PageView } from '../page-view';
import { numbersIn, operationsOf, ReplacedContent } from './content-operations';

/** What a state sets, by its key. */
export type StateEntries<V> = ReadonlyMap<string, V>;

/** What the states of a page's resources hold, and how one of LiveDoc's own is named there. */
export type StatesHeld<V> = {
  /** What the state of a name sets, less what the reader writes as an operator; null where the page has none by it. */
  readonly entries: (name: string) => StateEntries<V> | null;
  /** What the state of a name sets that the reader writes as an operator, as those operators. */
  readonly operators: (name: string) => string;
  /** An operator's value as a state holds it. */
  readonly value: (key: OperatorKey, operand: string) => V;
  /** Whether a value is a soft mask, which stands by the matrix it is set under. */
  readonly isMask: (value: V) => boolean;
  /** A soft mask set under a matrix, as it stands on the page. */
  readonly placed: (mask: V, matrix: PageMatrix) => V;
  /** The name of a state that sets exactly these. */
  readonly named: (entries: StateEntries<V>) => string;
};

/** The keys the reader writes only within a state, though an operator says each. */
export type OperatorKey = 'ML' | 'RI';

const OPERATOR_KEYS: Readonly<
  Record<string, { readonly key: OperatorKey; readonly first: string }>
> = {
  // The miter limit and the rendering intent, and what each is before a page says (ISO 32000-1, table 52).
  M: { key: 'ML', first: '10' },
  ri: { key: 'RI', first: '/RelativeColorimetric' },
};
const WORDS: ReadonlySet<string> = new Set(['q', 'Q', 'cm', 'BT', 'ET', 'gs', 'M', 'ri']);
const IDENTITY: PageMatrix = [1, 0, 0, 1, 0, 0];
/** More than a reader keeps of a number. */
const MATRIX_DIGITS = 10;

const isIdentity = (matrix: PageMatrix): boolean =>
  matrix.every((value, at) => Math.abs(value - IDENTITY[at]!) < 1e-9);

/** The matrix that undoes another; null where none does. */
function undone([a, b, c, d, e, f]: PageMatrix): PageMatrix | null {
  const size = a * d - b * c;
  if (!Number.isFinite(1 / size)) return null;
  return [d / size, -b / size, -c / size, a / size, (c * f - d * e) / size, (b * e - a * f) / size];
}

/** The operator that sets a matrix, exact enough that one and the one that undoes it leave the page where it was. */
const cm = (matrix: PageMatrix): string =>
  `${matrix.map((value) => value.toFixed(MATRIX_DIGITS).replace(/\.?0+$/, '')).join(' ')} cm`;

/** `content` with each state it names made whole; null where every state is whole as it stands. */
export function wholeStates<V>(content: Uint8Array, held: StatesHeld<V>): Uint8Array | null {
  type State = { readonly entries: StateEntries<V>; readonly matrix: PageMatrix };
  let state: State = { entries: new Map(), matrix: IDENTITY };
  const saved: State[] = [];
  let inText = false;
  const replaced = new ReplacedContent(content);
  for (const operation of operationsOf(content, WORDS)) {
    const { word, operands, names } = operation;
    if (word === 'q') saved.push(state);
    else if (word === 'Q') state = saved.pop() ?? state;
    else if (word === 'BT' || word === 'ET') inText = word === 'BT';
    else if (word === 'cm') {
      const matrix = numbersIn(operands);
      if (matrix?.length === 6)
        state = {
          ...state,
          matrix: PageView.compose(matrix as unknown as PageMatrix, state.matrix),
        };
    } else {
      const operator = OPERATOR_KEYS[word];
      const name = names[0] ?? '';
      const own = operator
        ? new Map([[operator.key as string, held.value(operator.key, operands)]])
        : held.entries(name);
      if (!own) continue;
      // What a page says again as it is from the start is nothing to keep.
      if (operator && operands === operator.first && !state.entries.has(operator.key)) continue;
      const moved = !isIdentity(state.matrix);
      const entries = new Map(state.entries);
      let placed = false;
      for (const [key, value] of own) {
        const isMask = moved && held.isMask(value);
        placed ||= isMask;
        entries.set(key, isMask ? held.placed(value, state.matrix) : value);
      }
      state = { ...state, entries };
      const operators = operator ? '' : held.operators(name);
      const whole = !operator && !placed && operators === '' && entries.size === own.size;
      const masked = moved && [...entries.values()].some(held.isMask);
      if (whole && !masked) continue;
      if (entries.size === 0) {
        replaced.put(operation, operators);
        continue;
      }
      const set = `/${held.named(entries)} gs`;
      const back = masked && !inText ? undone(state.matrix) : null;
      replaced.put(
        operation,
        `${operators}${back ? `${cm(back)} ${set} ${cm(state.matrix)}` : set}`,
      );
    }
  }
  return replaced.changed ? replaced.bytes() : null;
}
