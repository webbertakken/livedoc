// The counter of written rows (docs/specs/016-platform/written-rows.md "The counter"): a Durable Object for each payer,
// and one more, `everyone`, for all of them together. A single writer each, so two requests asking for the last rows at
// the same moment are answered one after the other. Rows are either written, which is for the day, or held for a change
// that has not ended, which is for a moment: only the first closes anybody's day. A payer's counter borrows from
// everyone's a little ahead, and gives back all but a small lot as soon as it is not needed.
import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../types';
import { EARLY_WARNING_ROWS, HELD_PAUSE_MS, HELD_ROWS_MAX } from './ceilings';
import { DayCount, nextUtcDay } from './day-count';
import { groupIsFull, payerIsFull, shareOf } from './full';
import { Payer, type PayerGroup } from './payer';
import { tellOperatorOfRows, type RowsNews } from './tell-operator';

/** `until`: when to ask again (ms). */
export type Taken = { readonly ok: true } | { readonly ok: false; readonly until: number };

/**
 * `change`: weighed from what was sent. `known`: counted from what is stored, which a copy will write. `goes-on`: what
 * goes on past a ceiling, within a grace.
 */
export type TakenFor = 'change' | 'known' | 'goes-on';

/** The one counter all payers share. */
export const EVERYONE = 'everyone';

/** Rows counted for each row the counter itself writes. */
const STEP_ROWS = 5_000;
/** The most a payer's counter keeps of everyone's rows for later, and leaves untold of what was written. */
const LOT_ROWS = 2_000;
/** A counter left alone this long gives back what it holds, stores what it counted and sleeps. Safe range 1 to 8 s. */
const REST_MS = 2_000;
/** After an email that did not go, the next try. */
const TELL_AGAIN_MS = 5 * 60_000;

const TOLD_KEY = 'told';

export class WrittenRowsLedger extends DurableObject<Env> {
  private readonly written: DayCount;
  private group: PayerGroup = 'house';
  // A payer's: rows held by changes that have not ended.
  private held = 0;
  // A payer's: rows borrowed from everyone's that nobody holds; below none, written and never borrowed.
  private lot = 0;
  // A payer's: what everyone's counter believes it has out here, and what it wrote that everyone's has not heard of.
  private borrowed = 0;
  private untold = 0;
  // Everyone's: rows out with the payers of a group.
  private readonly lent = new Map<PayerGroup, number>();
  private resting: ReturnType<typeof setTimeout> | null = null;
  private sayAgainAt = 0;
  private readonly tryAgainAt = new Map<RowsNews, number>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.written = new DayCount(ctx.storage.kv, STEP_ROWS);
  }

  /** `rows` held for this payer, all of them or none, until `settle` says how many were written. */
  async take(named: string, rows: number, takenFor: TakenFor): Promise<Taken> {
    const now = Date.now();
    const payer = this.begin(named, now);
    if (!Payer.isCapped(payer)) return { ok: true };
    const goesOn = takenFor === 'goes-on';
    const written = this.written.of(payer.group);
    if (payerIsFull(payer.group, written, rows, goesOn)) {
      this.sayFull(`${payer.group}-payer`, now, `written=${written}`);
      return { ok: false, until: nextUtcDay(now) };
    }
    // The rest is only held: by his own changes under way, which end soon.
    const tooMuchAtOnce =
      takenFor === 'change' && this.held > 0 && this.held + rows > HELD_ROWS_MAX;
    if (tooMuchAtOnce || payerIsFull(payer.group, written + this.held, rows, goesOn)) {
      console.warn(`[written-rows] held-up group=${payer.group} held=${this.held} rows=${rows}`);
      return { ok: false, until: now + HELD_PAUSE_MS };
    }
    // Held before everyone's counter is asked, so a second take that comes meanwhile sees them gone.
    this.held += rows;
    this.lot -= rows;
    if (this.lot >= 0) return { ok: true };
    const loan = await this.everyone().lend(payer.group, -this.lot, goesOn, written);
    if ('until' in loan) {
      this.held -= rows;
      this.lot += rows;
      return { ok: false, until: loan.until };
    }
    this.borrowed += loan.rows;
    this.lot += loan.rows;
    return { ok: true };
  }

  /** A change ended, or a room fell quiet: `held` rows are free again, `written` of the day's are gone. */
  settle(named: string, held: number, written: number): void {
    this.begin(named, Date.now());
    const freed = Math.min(held, this.held);
    this.held -= freed;
    this.written.add(this.group, written);
    this.lot += freed - written;
    this.untold += written;
    if (Math.abs(this.lot) > LOT_ROWS || this.untold > LOT_ROWS) this.tellEveryone(LOT_ROWS);
  }

  /** `rows` gone already for what goes on past a ceiling: counted whatever the answer, which says if more may go. */
  async goOn(named: string, rows: number): Promise<Taken> {
    const taken = await this.take(named, rows, 'goes-on');
    this.settle(named, taken.ok ? rows : 0, rows);
    return taken;
  }

  /** Rows counted here today, by whoever they are of, those only held included. */
  usedToday(): number {
    this.turn(Date.now());
    return this.written.total() + this.held + sumOf(this.lent);
  }

  // --- everyone's counter ---

  /**
   * At least `need` rows of the group's, and a lot when there is one; or when to ask again: the next day where the rows
   * written stand in the way, in a moment where those that are only held do. `his`: what the payer has written.
   */
  lend(
    group: PayerGroup,
    need: number,
    goesOn: boolean,
    his: number,
  ): { rows: number } | { until: number } {
    const now = Date.now();
    this.begin(null, now);
    if (group === 'operator' || group === 'house') return this.lendOut(group, need);
    const written = { group: this.written.of(group), all: this.written.total() };
    const share = shareOf(group, written);
    if (!goesOn && his + need > share) {
      console.warn(`[written-rows] refused ceiling=share group=${group} share=${share} his=${his}`);
      return { until: nextUtcDay(now) };
    }
    const full = groupIsFull(group, written, need, goesOn);
    if (full) {
      this.hear(`${group}-${full}`);
      console.warn(
        `[written-rows] refused ceiling=${full} group=${group} written=${written.group} all=${written.all}`,
      );
      return { until: nextUtcDay(now) };
    }
    const used = {
      group: written.group + (this.lent.get(group) ?? 0),
      all: written.all + sumOf(this.lent),
    };
    if (!groupIsFull(group, used, need + LOT_ROWS, goesOn))
      return this.lendOut(group, need + LOT_ROWS);
    if (!groupIsFull(group, used, need, goesOn)) return this.lendOut(group, need);
    console.warn(`[written-rows] held-up group=${group} lent=${used.group - written.group}`);
    return { until: now + HELD_PAUSE_MS };
  }

  /** A payer wrote `written` rows, and has `lent` more of the group's out than before, or fewer. */
  hearWritten(group: PayerGroup, written: number, lent: number): void {
    this.begin(null, Date.now());
    this.written.add(group, written);
    this.lent.set(group, Math.max(0, (this.lent.get(group) ?? 0) + lent));
    if (this.written.total() >= EARLY_WARNING_ROWS) this.hear('early');
  }

  /** Tells the operator once a day of each thing; one that did not go is tried again. */
  hear(news: RowsNews): void {
    const now = Date.now();
    this.begin(null, now);
    const told = this.toldToday(now);
    if (told.includes(news) || now < (this.tryAgainAt.get(news) ?? 0)) return;
    this.tryAgainAt.set(news, now + TELL_AGAIN_MS);
    const counts = { all: this.written.total(), guests: this.written.of('guest') };
    this.ctx.waitUntil(
      tellOperatorOfRows(this.env, news, counts, now).then((sent) => {
        if (!sent) return;
        this.ctx.storage.kv.put(TOLD_KEY, {
          until: nextUtcDay(now),
          news: [...this.toldToday(Date.now()), news],
        });
      }),
    );
  }

  private lendOut(group: PayerGroup, rows: number): { rows: number } {
    this.lent.set(group, (this.lent.get(group) ?? 0) + rows);
    return { rows };
  }

  private toldToday(now: number): RowsNews[] {
    const told = this.ctx.storage.kv.get<{ until: number; news: RowsNews[] }>(TOLD_KEY);
    return told && now < told.until ? told.news : [];
  }

  // --- both ---

  private begin(named: string | null, now: number): Payer {
    const payer = Payer.read(named) ?? Payer.house;
    this.group = payer.group;
    this.turn(now);
    if (this.resting !== null) clearTimeout(this.resting);
    this.resting = setTimeout(() => this.rest(), REST_MS);
    return payer;
  }

  // Yesterday's written rows are over, and so is what a counter that lost its memory never gave back.
  private turn(now: number): void {
    if (!this.written.turn(now)) return;
    this.untold = 0;
    this.lent.clear();
  }

  private sayFull(news: RowsNews, now: number, why: string): void {
    console.warn(`[written-rows] refused ceiling=payer group=${this.group} ${why}`);
    if (now < this.sayAgainAt) return;
    this.sayAgainAt = now + TELL_AGAIN_MS;
    this.ctx.waitUntil(this.everyone().hear(news));
  }

  private everyone(): DurableObjectStub<WrittenRowsLedger> {
    const ledgers = this.env.WRITTEN_ROWS_LEDGER!;
    return ledgers.get(ledgers.idFromName(EVERYONE));
  }

  // What was written and not told yet, and the lot down to `keep`: all the rest is everybody's again.
  private tellEveryone(keep: number): void {
    const written = this.untold;
    this.lot = Math.min(Math.max(this.lot, 0), keep);
    const lent = this.lot + this.held - this.borrowed;
    if (written === 0 && lent === 0) return;
    this.untold = 0;
    this.borrowed += lent;
    this.ctx.waitUntil(
      this.everyone()
        .hearWritten(this.group, written, lent)
        .catch((error: unknown) => {
          // Kept, and told with the next.
          this.untold += written;
          this.borrowed -= lent;
          console.error('[written-rows] everyone.unreached', error);
        }),
    );
  }

  private rest(): void {
    this.resting = null;
    this.tellEveryone(0);
    this.written.rest();
  }
}

const sumOf = (rows: ReadonlyMap<PayerGroup, number>): number =>
  [...rows.values()].reduce((sum, n) => sum + n, 0);
