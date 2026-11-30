// Left-out functions as a file brings them (docs/specs/029-sheets/formulas.md "Left-out functions", D578): a formula
// calling one keeps the value its file cached, its block's other cells kept as plain values, and the import report
// counts them.
import { parseFormula } from '../formula/parse';
import { cachedValueOf, leftOutCalls } from '../formula/left-out-functions';
import { storedAst } from '../formula/stored';
import type { StoredFormula } from '../sheet';
import type { FileCell, FileLoss, FileValue } from './workbook-file';

/** A sheet's tally of the formulas calling left-out functions, and which. */
export type LeftOutTally = { count: number; functions: Set<string> };

export const leftOutTally = (): LeftOutTally => ({ count: 0, functions: new Set() });

/** Whether a file's block formula calls a left-out function: its block then stays as the file cached it. */
export function callsLeftOut(cell: FileCell): boolean {
  if (!cell.spans || cell.formula === undefined) return false;
  const parsed = parseFormula(cell.formula);
  return parsed.ok && leftOutCalls(parsed.ast).length > 0;
}

/** A compiled formula with its file's value as its cached value when it calls a left-out function, tallied. */
export function withCachedValue(
  formula: StoredFormula,
  value: FileValue | undefined,
  tally: LeftOutTally,
): StoredFormula {
  const ast = storedAst(formula);
  const names = ast ? leftOutCalls(ast) : [];
  if (names.length === 0) return formula;
  tally.count++;
  for (const name of names) tally.functions.add(name);
  return value ? { ...formula, c: cachedValueOf(value) } : formula;
}

/** The sheet's report line, when it holds any; logged once a sheet. */
export function leftOutLoss(sheet: string, tally: LeftOutTally): FileLoss | null {
  if (tally.count === 0) return null;
  const functions = [...tally.functions].sort();
  console.info(
    `[workbook-file] left-out functions sheet=${sheet} formulas=${tally.count} ${functions.join(',')}`,
  );
  return { k: 'functions_left_out', sheet, count: tally.count, functions };
}
