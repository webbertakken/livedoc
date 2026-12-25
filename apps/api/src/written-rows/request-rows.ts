// One request's written rows (docs/specs/016-platform/written-rows.md "Counting"): what it reserved before it ran, what
// D1 said it wrote, and the difference told to its payer's counter once everything it started has ended. What a room
// writes for it, the room tells by itself.
import { HELD_ROWS_MAX, PAYER_ROWS_PER_DAY } from './ceilings';
import type { TakenFor } from './ledger';
import type { RowLedger } from './ledger-client';
import type { WriteMode } from './going-on';
import { Payer } from './payer';
import { ChangeTooLargeError, WritesPausedError, type RowTally } from './tally';

/** What a request that was not weighed holds from its first write on. */
const UNWEIGHED_ROWS = 50;

export class RequestRows implements RowTally {
  private readonly ledger: RowLedger;
  private mode: WriteMode;
  private who: Payer;
  private held = 0;
  private written = 0;
  private asked: Promise<number | null> | null = null;
  // Who asks is known only a few reads into the request; until then its network stands in and is never refused.
  private known = false;
  private readonly before: { payer: Payer; held: number; written: number }[] = [];

  // What the request may write, weighed from its body.
  private readonly weight: number;

  constructor(ledger: RowLedger, payer: Payer, mode: WriteMode, weight: number) {
    this.weight = weight;
    this.ledger = ledger;
    this.who = payer;
    this.mode = mode;
  }

  get payer(): Payer {
    return this.who;
  }

  /** Who asks is known now. What was written before stays with the network that stood in. */
  isPaidBy(payer: Payer): void {
    this.before.push({ payer: this.who, held: this.held, written: this.written });
    this.written = this.held = 0;
    this.asked = null;
    this.who = payer;
    this.known = true;
  }

  add(rows: number): void {
    this.written += rows;
  }

  async admit(): Promise<'go' | 'skip'> {
    this.asked ??= this.hold(UNWEIGHED_ROWS, this.mode === 'change' ? 'change' : 'goes-on');
    const until = await this.asked;
    if (until === null) return 'go';
    if (this.mode === 'read' || (this.mode === 'change' && !this.known)) return 'skip';
    throw new WritesPausedError(until);
  }

  /** A change holds what it weighs before it runs, or meets WritesPausedError; anything else asks as it first writes. */
  async open(): Promise<void> {
    if (this.mode !== 'change') return;
    // More than he may write in a whole day is no change he can make, today or tomorrow: nothing is held for it.
    if (Payer.isCapped(this.who) && this.weight > PAYER_ROWS_PER_DAY[this.who.group])
      throw new ChangeTooLargeError(this.weight);
    this.asked = this.hold(Math.min(this.weight, HELD_ROWS_MAX), 'change');
    const until = await this.asked;
    if (until !== null) throw new WritesPausedError(until);
  }

  async reserve(rows: number): Promise<void> {
    const until = await this.hold(rows, 'known');
    if (until !== null) throw new WritesPausedError(until);
  }

  /** Gives back what was held and tells what was written, so far. */
  async settle(): Promise<void> {
    const now = { payer: this.who, held: this.held, written: this.written };
    this.written = this.held = 0;
    await Promise.all(
      [...this.before.splice(0), now].map(({ payer, held, written }) =>
        this.ledger.settle(payer, held, written),
      ),
    );
  }

  // Null once held, or when the payer may write again.
  private async hold(rows: number, takenFor: TakenFor): Promise<number | null> {
    const taken = await this.ledger.take(this.who, rows, takenFor);
    if (!taken.ok) return taken.until;
    this.held += rows;
    return null;
  }
}

/** The house's own work: counted, never asked. */
export class HouseRows implements RowTally {
  readonly payer = Payer.house;
  private readonly ledger: RowLedger;
  private written = 0;

  constructor(ledger: RowLedger) {
    this.ledger = ledger;
  }

  add(rows: number): void {
    this.written += rows;
  }

  admit(): Promise<'go'> {
    return Promise.resolve('go');
  }

  reserve(): Promise<void> {
    return Promise.resolve();
  }

  async settle(): Promise<void> {
    const rows = this.written;
    this.written = 0;
    await this.ledger.settle(this.payer, 0, rows);
  }
}
