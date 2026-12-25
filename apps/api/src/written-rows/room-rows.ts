// A room's written rows (docs/specs/016-platform/written-rows.md "In a room"): everything its storage and its D1 calls
// write is added up for whoever caused it. A room holds rows in advance for each payer, so a frame is judged without
// waiting; it asks for more once they run out, and tells the difference when it falls quiet.
import { UNREACHED_PAUSE_MS, type RowLedger } from './ledger-client';
import { Payer } from './payer';
import { currentTally, underTally, WritesPausedError, type RowTally } from './tally';

/** Rows held at once for one payer: minutes of typing (default). Safe range 200 to 5,000. */
export const ROOM_HOLDS_ROWS = 1_000;
/** Rows written beyond what is held at which the payer's counter is told at once, not after the quiet spell. */
const TOLD_AT_ONCE_ROWS = 200;
/** Such rows at which the next step waits until the counter has heard of them. */
const OWED_MAX_ROWS = 10_000;
/** A room quiet this long tells its counters what it wrote. It keeps the room awake no longer than the runtime does. */
export const ROOM_SETTLES_MS = 5_000;

type Account = {
  readonly payer: Payer;
  /** Held in advance, and written since the counter was last told. */
  held: number;
  written: number;
  /** Written, and on the way to the counter. */
  telling: { readonly rows: number; readonly heard: Promise<void> } | null;
  /** The counter's last answer: when he may write again, 0 for now. Null until it has answered since the room woke. */
  answer: number | null;
  asking: Promise<void> | null;
};

const isPaused = (account: Account): boolean => (account.answer ?? 0) > Date.now();

const owedBy = (account: Account): number =>
  account.written - account.held + (account.telling?.rows ?? 0);

type Storage = Pick<DurableObjectStorage, 'kv'>;
const LAST_PAYER_KEY = 'rows-payer';

export class RoomRows {
  private readonly ledger: RowLedger | null;
  private readonly storage: Storage;
  private readonly accounts = new Map<string, Account>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  // Who wrote here last, whom the room's after-work is charged to.
  private last: Payer | null = null;
  private stored: string | null = null;
  private readonly begun = new WeakSet<RowTally>();

  // Told what the counter answered: when a payer may write again, 0 for now. A room that sleeps forgets it, so whoever
  // hears it keeps it where it outlives the sleep.
  private readonly answered: (payer: Payer, until: number) => void;

  constructor(
    ledger: RowLedger | null,
    storage: Storage,
    answered: (payer: Payer, until: number) => void = () => {},
  ) {
    this.ledger = ledger;
    this.answered = answered;
    this.storage = storage;
    if (!ledger) return;
    const stored = storage.kv?.get(LAST_PAYER_KEY);
    this.stored = typeof stored === 'string' ? stored : null;
    this.last = Payer.read(this.stored);
  }

  /** Runs `work` for `payer`: every row it leads to, now or later, is charged to it. */
  run<T>(payer: Payer, work: () => T): T {
    return this.ledger ? underTally(this.tallyOf(payer), work) : work();
  }

  /** Runs the room's own after-work, for whoever wrote here last. */
  runAfterWork<T>(work: () => T): T {
    return this.run(this.last ?? Payer.house, work);
  }

  /** Rows this room's storage wrote, for whoever is being worked for. */
  add(rows: number): void {
    if (!this.ledger || rows === 0) return;
    const tally = currentTally();
    if (tally) tally.add(rows);
    else this.addTo(this.last ?? Payer.house, rows);
  }

  /**
   * The counter's answer about `payer`, asked for now: what his first change since the room woke waits for, and his
   * first after a pause. Null once it is in. A room that let the change through and asked behind it would take one
   * each time it wakes, whatever the counter says.
   */
  awaited(payer: Payer): Promise<void> | null {
    if (!this.ledger || !Payer.isCapped(payer)) return null;
    const account = this.accountOf(payer);
    const known = account.answer === 0 || isPaused(account);
    return known ? null : this.ask(account, 0);
  }

  /**
   * Whether `payer` may change something now, judged at once: null, or when it may again (ms). Asks for more rows
   * behind the answer when those held have run out.
   */
  pausedUntil(payer: Payer): number | null {
    if (!this.ledger || !Payer.isCapped(payer)) return null;
    const account = this.accountOf(payer);
    if (isPaused(account)) return account.answer;
    if (account.held <= account.written) void this.ask(account, 0);
    // The counter has not answered for a great many frames: they wait until it does.
    return owedBy(account) >= OWED_MAX_ROWS ? Date.now() + UNREACHED_PAUSE_MS : null;
  }

  /** The room will set an alarm: what it does then is for whoever wrote here last, also after it slept. */
  rememberPayer(): void {
    if (!this.ledger || !this.last) return;
    const written = Payer.write(this.last);
    if (written === this.stored) return;
    this.stored = written;
    this.storage.kv?.put(LAST_PAYER_KEY, written);
  }

  /** Tells every counter what was written, or gives back what was not. */
  async settle(): Promise<void> {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    await Promise.all([...this.accounts.values()].map((account) => this.tell(account)));
  }

  private tallyOf(payer: Payer): RowTally {
    const tally: RowTally = {
      payer,
      add: (rows) => {
        this.begun.add(tally);
        this.addTo(payer, rows);
      },
      admit: () => Promise.resolve('go'),
      reserve: async (rows) => {
        if (!this.ledger || !Payer.isCapped(payer)) return;
        const account = this.accountOf(payer);
        await account.asking;
        if (account.held - account.written < rows) await this.ask(account, rows);
        if (isPaused(account)) throw new WritesPausedError(account.answer!);
      },
    };
    return tally;
  }

  /**
   * Before a step is stored: waits while the counter has not heard of many rows already written here, so large steps
   * asked for together are counted one after the other. Throws WritesPausedError once paused.
   */
  async ready(): Promise<void> {
    const tally = currentTally();
    if (!this.ledger || !tally || !Payer.isCapped(tally.payer)) return;
    const account = this.accountOf(tally.payer);
    await account.telling?.heard;
    await this.ask(account, 0);
    if (isPaused(account)) throw new WritesPausedError(account.answer!);
  }

  /**
   * Whether `ready` would wait: the usual step does not, and is stored in the same turn. Work that has begun to write
   * is never held up, so it lands whole.
   */
  get owesMuch(): boolean {
    const tally = currentTally();
    if (!this.ledger || !tally || this.begun.has(tally)) return false;
    const account = this.accounts.get(Payer.write(tally.payer));
    return account !== undefined && owedBy(account) >= OWED_MAX_ROWS;
  }

  private accountOf(payer: Payer): Account {
    const key = Payer.write(payer);
    const known = this.accounts.get(key);
    if (known) return known;
    const account: Account = {
      payer,
      held: 0,
      written: 0,
      telling: null,
      answer: null,
      asking: null,
    };
    this.accounts.set(key, account);
    return account;
  }

  private addTo(payer: Payer, rows: number): void {
    if (payer.group !== 'house') this.last = payer;
    const account = this.accountOf(payer);
    account.written += rows;
    // After this turn, so a batch is told once and whole.
    if (account.written - account.held >= TOLD_AT_ONCE_ROWS && !account.telling)
      queueMicrotask(() => void this.tell(account));
    this.settleSoon();
  }

  private settleSoon(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.settle(), ROOM_SETTLES_MS);
  }

  // Rows for what is owed, for `rows` more, and to hold. One question at a time for a payer.
  private ask(account: Account, rows: number): Promise<void> {
    if (account.asking && rows === 0) return account.asking;
    const wanted = Math.max(rows + account.written - account.held, 0) + ROOM_HOLDS_ROWS;
    this.settleSoon();
    const takenFor = rows > 0 ? 'known' : 'change';
    const asking = this.ledger!.take(account.payer, wanted, takenFor).then((taken) => {
      if (taken.ok) account.held += wanted;
      account.answer = taken.ok ? 0 : taken.until;
      if (account.asking === asking) account.asking = null;
      this.answered(account.payer, account.answer);
    });
    account.asking = asking;
    return asking;
  }

  private async tell(account: Account): Promise<void> {
    await account.asking;
    await account.telling?.heard;
    const { held, written } = account;
    if (held === 0 && written === 0) return;
    account.held = account.written = 0;
    const heard = this.ledger!.settle(account.payer, held, written).then((told) => {
      account.telling = null;
      if (told) return;
      account.held += held;
      account.written += written;
      this.settleSoon();
    });
    account.telling = { rows: Math.max(0, written - held), heard };
    await heard;
  }
}

/** A room's storage with every row it writes told to `add`: statements, key-value entries and alarms alike. */
export function meteredStorage(
  storage: DurableObjectStorage,
  add: (rows: number) => void,
): DurableObjectStorage {
  const one =
    <A extends unknown[], R>(call: (...args: A) => R) =>
    (...args: A): R => {
      add(1);
      return call(...args);
    };
  const sql = storage.sql as SqlStorage | undefined;
  const kv = storage.kv as SyncKvStorage | undefined;
  // Handed on as they came: one key or several, with whatever options.
  const raw = storage as unknown as Record<'put' | 'delete', (...args: unknown[]) => unknown>;
  const overrides: Record<string, unknown> = {
    put: (key: string | Record<string, unknown>, ...rest: unknown[]) => {
      add(typeof key === 'string' ? 1 : Object.keys(key).length);
      return raw.put(key, ...rest);
    },
    delete: (key: string | string[], ...rest: unknown[]) => {
      add(typeof key === 'string' ? 1 : key.length);
      return raw.delete(key, ...rest);
    },
    setAlarm: one((at: number | Date) => storage.setAlarm(at)),
    deleteAlarm: one(() => storage.deleteAlarm()),
  };
  if (sql)
    overrides.sql = overlay(sql, {
      exec: (query: string, ...bindings: unknown[]) => {
        const cursor = sql.exec(query, ...bindings);
        // Known as the statement returns: SQLite writes every row before it answers the first.
        const { rowsWritten } = cursor;
        if (rowsWritten > 0) add(rowsWritten);
        return cursor;
      },
    });
  if (kv)
    overrides.kv = overlay(kv, {
      put: one((key: string, value: unknown) => kv.put(key, value)),
      delete: one((key: string) => kv.delete(key)),
    });
  return overlay(storage, overrides);
}

/** `target` with some of its members replaced; the rest are its own, called on it. */
export function overlay<T extends object>(target: T, members: Record<string, unknown>): T {
  return new Proxy(target, {
    get: (own, key) => {
      if (typeof key === 'string' && Object.hasOwn(members, key)) return members[key];
      const value: unknown = Reflect.get(own, key, own);
      return typeof value === 'function'
        ? (value as (...args: unknown[]) => unknown).bind(own)
        : value;
    },
    has: (own, key) => Reflect.has(own, key),
  });
}
