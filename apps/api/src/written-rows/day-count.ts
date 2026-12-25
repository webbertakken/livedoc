// Counts for one UTC day, kept in memory and written ahead of themselves (docs/specs/016-platform/written-rows.md
// "What counting costs"): storage holds a number `step` above the count, so thousands of rows are counted for one
// written, and a counter that loses its memory goes on from a number that is never too low.

const DAY_MS = 86_400_000;

export const utcDay = (now: number): number => Math.floor(now / DAY_MS);
export const nextUtcDay = (now: number): number => (utcDay(now) + 1) * DAY_MS;

type Kv = { get(key: string): unknown; put(key: string, value: unknown): void };
type Stored = { day: number; counts: Record<string, number> };

const KEY = 'day';

export class DayCount {
  private readonly kv: Kv;
  private readonly step: number;
  private day = -1;
  private counts: Record<string, number> = {};
  private stored: Record<string, number> = {};

  constructor(kv: Kv, step: number) {
    this.kv = kv;
    this.step = step;
    const kept = kv.get(KEY) as Stored | undefined;
    if (!kept) return;
    this.day = kept.day;
    this.counts = { ...kept.counts };
    this.stored = { ...kept.counts };
  }

  /** Whether `now` opened a day this count had not seen: every count is none again. */
  turn(now: number): boolean {
    const day = utcDay(now);
    if (day === this.day) return false;
    this.day = day;
    this.counts = {};
    this.stored = {};
    return true;
  }

  of(name: string): number {
    return this.counts[name] ?? 0;
  }

  total(): number {
    return Object.values(this.counts).reduce((sum, n) => sum + n, 0);
  }

  /** `rows` more, or fewer when they are given back; never below none. */
  add(name: string, rows: number): void {
    const count = Math.max(0, this.of(name) + rows);
    this.counts[name] = count;
    if (count > (this.stored[name] ?? 0)) this.store({ ...this.stored, [name]: count + this.step });
  }

  /** The counter rests: storage holds the counts as they are. */
  rest(): void {
    const settled = Object.entries(this.stored).every(([name, n]) => n === this.of(name));
    if (!settled) this.store({ ...this.counts });
  }

  private store(counts: Record<string, number>): void {
    this.stored = counts;
    this.kv.put(KEY, { day: this.day, counts } satisfies Stored);
  }
}
