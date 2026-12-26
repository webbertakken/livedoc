// Words outlined on a scaled part of the page (docs/specs/035-pdf-documents/saving.md "A page written anew"). The
// reader writes a text object where it stands on the page, its scale in its own matrix, but the width of its outline
// as the content said it, which the page's scale no longer reaches. So such a text object is set where the page's own
// matrix stands before the reader opens the file: the scale in its text matrix, its line's width and dashes at the
// size they are drawn. Pure: decoded bytes in, decoded bytes out.
import type { PageMatrix } from '../engine-contract';
import { PageView } from '../page-view';
import {
  numbersIn,
  operationsOf,
  ReplacedContent,
  written,
  type ContentOperation,
} from './content-operations';
import { IDENTITY } from './object-matrix';
import { SHOWS, showsIn } from './text-objects';
import { cm, numbersOfMatrix } from './whole-states';

/** The text rendering modes that outline (ISO 32000-1, table 106). */
const OUTLINES: ReadonlySet<number> = new Set([1, 2, 5, 6]);
const WORDS: ReadonlySet<string> = new Set([
  ...['q', 'Q', 'cm', 'w', 'd', 'Tr', 'BT', 'Tm', 'ET'],
  ...SHOWS,
]);
/** How far a scale may lie from 1 and be none. */
const SCALE_SLACK = 1e-4;

type State = {
  readonly matrix: PageMatrix;
  readonly width: number;
  readonly dashes: string | null;
  readonly mode: number;
};

/** The size a line is drawn at under a matrix; one the matrix stretches is drawn at the mean of both ways. */
const scaleOf = ([a, b, c, d]: PageMatrix): number => Math.sqrt(Math.abs(a * d - b * c));

const isScaled = ([a, b, c, d]: PageMatrix): boolean =>
  Math.abs(Math.hypot(a, b) - 1) > SCALE_SLACK || Math.abs(Math.hypot(c, d) - 1) > SCALE_SLACK;

/** Dashes at another size: `[3 2] 1` twice as large is `[6 4] 2`. */
const scaledDashes = (dashes: string, scale: number): string =>
  dashes.replace(/[-+.\d]+/g, (number) => written(Number(number) * scale));

/** `content` with each text object outlined on a scaled part set where the page's own matrix stands; null for none. */
export function outlinedWords(content: Uint8Array): Uint8Array | null {
  const operations = [...operationsOf(content, WORDS)];
  const replaced = new ReplacedContent(content);
  let state: State = { matrix: IDENTITY, width: 1, dashes: null, mode: 0 };
  const saved: State[] = [];
  /** What the text object now read is moved by, back to the page's own matrix and at what size; null for none. */
  let moved: { readonly back: PageMatrix; readonly scale: number } | null = null;

  const line = (scale: number): string =>
    `${written(state.width * scale)} w${state.dashes === null ? '' : ` ${scaledDashes(state.dashes, scale)} d`}`;
  const put = (operation: ContentOperation, text: string) => replaced.put(operation, text);

  for (const [at, operation] of operations.entries()) {
    const { word, operands } = operation;
    if (word === 'q') saved.push(state);
    else if (word === 'Q') state = saved.pop() ?? state;
    else if (word === 'cm') {
      const own = numbersIn(operands);
      if (own?.length === 6)
        state = {
          ...state,
          matrix: PageView.compose(own as unknown as PageMatrix, state.matrix),
        };
    } else if (word === 'w') {
      state = { ...state, width: Number(operands) || 0 };
      if (moved) put(operation, `${written(state.width * moved.scale)} w`);
    } else if (word === 'd') {
      state = { ...state, dashes: operands };
      if (moved) put(operation, `${scaledDashes(operands, moved.scale)} d`);
    } else if (word === 'Tr') state = { ...state, mode: Number(operands) };
    else if (word === 'BT') {
      const back =
        isScaled(state.matrix) &&
        showsIn(operations, at + 1, state.mode, OUTLINES) &&
        PageView.undone(state.matrix);
      if (!back) continue;
      moved = { back, scale: scaleOf(state.matrix) };
      put(operation, `${cm(back)} ${line(moved.scale)} BT ${numbersOfMatrix(state.matrix)} Tm`);
    } else if (word === 'Tm' && moved) {
      const own = numbersIn(operands);
      if (own?.length === 6)
        put(
          operation,
          `${numbersOfMatrix(PageView.compose(own as unknown as PageMatrix, state.matrix))} Tm`,
        );
    } else if (word === 'ET' && moved) {
      put(operation, `ET ${cm(state.matrix)} ${line(1)}`);
      moved = null;
    }
  }
  return replaced.changed ? replaced.bytes() : null;
}
