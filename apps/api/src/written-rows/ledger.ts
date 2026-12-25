// The counter of written rows (docs/specs/016-platform/written-rows.md "Counting"): a Durable Object for each payer, and
// one more, `everyone`, for all of them together. A single writer each, so two requests asking for the last rows at the
// same moment are answered one after the other. A payer's counter takes rows from everyone's in lots and gives back what
// it did not use, so everyone's is asked once for many writes and its ceilings still hold.
import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../types';
import { EARLY_WARNING_ROWS } from './ceilings';
import { DayCount, nextUtcDay } from './day-count';
import { groupIsFull, payerIsFull } from './full';
import { Payer, type PayerGroup } from './payer';
import { tellOperatorOfRows, type RowsNews } from './tell-operator';

/** `until`: when the payer may write again (ms). */
export type Taken = { readonly ok: true } | { readonly ok: false; readonly until: number };

/** The one counter all payers share. */
export const EVERYONE = 'everyone';

/** Rows counted for each row the counter itself writes. */
const STEP_ROWS = 5_000;
/** How many rows a payer's counter takes from everyone's at once. */
const LOT_ROWS = 2_000;
/** A counter left alone this long gives back what it holds and stores what it counted. */
const REST_MS = 10_000;
/** After an email that did not go, the next try. */
const TELL_AGAIN_MS = 5 * 60_000;

const TOLD_KEY = 'told';

export class WrittenRowsLedger extends DurableObject<Env> {
  private readonly count: DayCount;
  // A payer's: rows taken from everyone's counter and not used yet; below none, used and still to be told.
  private lot = 0;
  private group: PayerGroup = 'house';
  private resting: ReturnType<typeof setTimeout> | null = null;
  private sayAgainAt = 0;
  private readonly tryAgainAt = new Map<RowsNews, number>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.count = new DayCount(ctx.storage.kv, STEP_ROWS);
  }

  /** `rows` for this payer, all of them or none. `goesOn`: for what goes on past a ceiling. */
  async take(written: string, rows: number, goesOn: boolean): Promise<Taken> {
    const now = Date.now();
    const payer = this.begin(written, now);
    const refused = { ok: false, until: nextUtcDay(now) } as const;
    if (!Payer.isCapped(payer)) {
      this.spend(rows);
      return { ok: true };
    }
    if (payerIsFull(payer.group, this.count.of(payer.group), rows, goesOn)) {
      const used = this.count.of(payer.group);
      console.warn(`[written-rows] refused ceiling=payer group=${payer.group} used=${used}`);
      if (now >= this.sayAgainAt) {
        this.sayAgainAt = now + TELL_AGAIN_MS;
        this.ctx.waitUntil(this.everyone().hear(`${payer.group}-payer`));
      }
      return refused;
    }
    // Held before everyone's counter is asked, so a second take that comes meanwhile sees them gone.
    this.spend(rows);
    if (this.lot >= 0) return { ok: true };
    const short = -this.lot;
    const lot = await this.everyone().lend(payer.group, short, goesOn);
    if (lot > 0) {
      this.lot += lot;
      return { ok: true };
    }
    this.spend(-rows);
    return refused;
  }

  /** What was written beyond what was taken, or, below none, what was taken and not written. Never refused. */
  settle(written: string, rows: number): void {
    this.begin(written, Date.now());
    this.spend(rows);
    if (this.lot < -LOT_ROWS) this.tellEveryone();
  }

  /** Rows counted here today, by whoever they are of. */
  usedToday(): number {
    this.count.turn(Date.now());
    return this.count.total();
  }

  // --- everyone's counter ---

  /** At least `need` rows of the group's, a lot when there is one; none when a ceiling is met. */
  lend(group: PayerGroup, need: number, goesOn: boolean): number {
    this.begin(null, Date.now());
    if (group === 'operator' || group === 'house') return this.lent(group, need);
    const used = { group: this.count.of(group), all: this.count.total() };
    const lot = need + LOT_ROWS;
    if (!groupIsFull(group, used, lot, goesOn)) return this.lent(group, lot);
    const full = groupIsFull(group, used, need, goesOn);
    if (!full) return this.lent(group, need);
    console.warn(
      `[written-rows] refused ceiling=${full} group=${group} used=${used.group} all=${used.all}`,
    );
    this.hear(`${group}-${full}`);
    return 0;
  }

  /** Rows a payer wrote beyond what it borrowed, or gives back. */
  use(group: PayerGroup, rows: number): void {
    this.begin(null, Date.now());
    this.count.add(group, rows);
    this.warnEarly();
  }

  /** Tells the operator once a day of each thing; one that did not go is tried again. */
  hear(news: RowsNews): void {
    const now = Date.now();
    this.begin(null, now);
    const told = this.toldToday(now);
    if (told.includes(news) || now < (this.tryAgainAt.get(news) ?? 0)) return;
    this.tryAgainAt.set(news, now + TELL_AGAIN_MS);
    const counts = { all: this.count.total(), guests: this.count.of('guest') };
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

  private lent(group: PayerGroup, rows: number): number {
    this.count.add(group, rows);
    this.warnEarly();
    return rows;
  }

  private warnEarly(): void {
    if (this.count.total() >= EARLY_WARNING_ROWS) this.hear('early');
  }

  private toldToday(now: number): RowsNews[] {
    const told = this.ctx.storage.kv.get<{ until: number; news: RowsNews[] }>(TOLD_KEY);
    return told && now < told.until ? told.news : [];
  }

  // --- both ---

  private begin(written: string | null, now: number): Payer {
    const payer = Payer.read(written) ?? Payer.house;
    this.group = payer.group;
    // Yesterday's rows are over, and so is what was left of yesterday's lot.
    if (this.count.turn(now)) this.lot = 0;
    if (this.resting !== null) clearTimeout(this.resting);
    this.resting = setTimeout(() => this.rest(), REST_MS);
    return payer;
  }

  private spend(rows: number): void {
    this.count.add(this.group, rows);
    this.lot -= rows;
  }

  private everyone(): DurableObjectStub<WrittenRowsLedger> {
    const ledgers = this.env.WRITTEN_ROWS_LEDGER!;
    return ledgers.get(ledgers.idFromName(EVERYONE));
  }

  private tellEveryone(): void {
    const rows = -this.lot;
    if (rows === 0) return;
    this.lot = 0;
    this.ctx.waitUntil(
      this.everyone()
        .use(this.group, rows)
        .catch((error: unknown) => {
          // Kept, and told at the next rest.
          this.lot -= rows;
          console.error('[written-rows] everyone.unreached', error);
        }),
    );
  }

  private rest(): void {
    this.resting = null;
    // Everyone's own counter lends and never borrows.
    this.tellEveryone();
    this.count.rest();
  }
}
