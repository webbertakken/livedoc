// Whose rows are being written now (docs/specs/016-platform/written-rows.md "Counting"). The one who pays travels with
// the work itself (AsyncLocalStorage), through every await, queue and timer it starts, so a route, a table or a
// statement that comes later is counted without anybody thinking of it.
import { AsyncLocalStorage } from 'node:async_hooks';
import { Payer } from './payer';

export type RowTally = {
  readonly payer: Payer;
  /** Rows the database says it wrote. */
  add(rows: number): void;
  /**
   * Before a write is sent to D1: `go`; or `skip`, for a read's own bookkeeping once its payer is paused. Throws
   * WritesPausedError where the work itself has to stop.
   */
  admit(): Promise<'go' | 'skip'>;
  /** Rows a step is about to write that its request does not show (a copy's), all of them or WritesPausedError. */
  reserve(rows: number): Promise<void>;
};

const tallies = new AsyncLocalStorage<RowTally>();

export const underTally = <T>(tally: RowTally, work: () => T): T => tallies.run(tally, work);
export const currentTally = (): RowTally | null => tallies.getStore() ?? null;

/** Whoever is being worked for, as a ticket or a header carries it; null where nobody counts. */
export function writtenPayer(): string | null {
  const tally = currentTally();
  return tally && Payer.write(tally.payer);
}

/** The payer has met a ceiling: answered 429 `writes_paused`, with when it may write again. */
export class WritesPausedError extends Error {
  readonly until: number;
  constructor(until: number) {
    super(`writes_paused until=${until}`);
    this.name = 'WritesPausedError';
    this.until = until;
  }
}

/** A change that weighs more than its payer may write in a whole day: answered 413, and never held. */
export class ChangeTooLargeError extends Error {
  constructor(rows: number) {
    super(`change_too_large rows=${rows}`);
    this.name = 'ChangeTooLargeError';
  }
}

/** The moment a WritesPausedError names, also after it crossed from a room, which keeps an error's message alone. */
export function pausedUntilOf(error: unknown): number | null {
  if (error instanceof WritesPausedError) return error.until;
  const named = error instanceof Error ? /writes_paused until=(\d+)/.exec(error.message) : null;
  return named ? Number(named[1]) : null;
}

/** Reserves before a step whose request is small and whose writing is not; nothing where nobody counts. */
export async function reserveRows(rows: number): Promise<void> {
  await currentTally()?.reserve(rows);
}
