// Text objects of a content stream as the steps that make a page whole read them (ISO 32000-1, 9.4): what shows words,
// and in which rendering mode.
import type { ContentOperation } from './content-operations';

/** The operators that show words. */
export const SHOWS: ReadonlySet<string> = new Set(['Tj', 'TJ', "'", '"']);

/** Whether the text object whose operations start at `from` shows words in one of `modes`; `mode` is in force there. */
export function showsIn(
  operations: readonly ContentOperation[],
  from: number,
  mode: number,
  modes: ReadonlySet<number>,
): boolean {
  let now = mode;
  for (let at = from; at < operations.length; at += 1) {
    const { word, operands } = operations[at]!;
    if (word === 'ET') return false;
    if (word === 'Tr') now = Number(operands);
    else if (SHOWS.has(word) && modes.has(now)) return true;
  }
  return false;
}
