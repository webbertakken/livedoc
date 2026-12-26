// A room's written rows (docs/specs/016-platform/written-rows.md "In a room"): everything its storage and its D1 calls
// write is added up for whoever caused it. A room holds rows in advance for each payer, so a frame is judged without
// waiting; it asks for more once they run out, and tells the difference when it falls quiet. A timer that waits keeps the
// room awake, which costs money by the second, so the room's timers go through here too ("Time awake").
import { HELD_PAUSE_MS, MS_AWAKE_PER_ROW } from './ceilings';
import { UNREACHED_PAUSE_MS, type RowLedger } from './ledger-client';
import { Payer } from './payer';
import { currentTally, underTally, WritesPausedError, type RowTally } from './tally';
import { rowsToKeep } from './weigh';

/** Rows held at once for one payer: minutes of typing (default). Safe range 200 to 5,000. */
export const ROOM_HOLDS_ROWS = 1_000;
/** Rows written beyond what is held at which the payer's counter is told at once, not after the quiet spell. */
const TOLD_AT_ONCE_ROWS = 200;
/** Time awake for a request (ms) that is told as it ends; less waits for the next. Safe range 500 to 5,000. */
const WAIT_TOLD_AT_ONCE_MS = 1_000;
/** Such rows at which the next step waits until the counter has heard of them. */
const OWED_MAX_ROWS = 10_000;
/**
 * A room quiet this long does what it left for then, and sleeps. Longer costs time awake after every change, shorter a
 * round of rows and calls at every pause in typing. Safe range 1 to 8 s.
 */
export const ROOM_RESTS_MS = 2_000;

/** Runs `work` in `ms`; returns how to call it off. */
export type RoomTimer = (ms: number, work: () => void) => () => void;

type Account = {
  readonly payer: Payer;
  /** Held in advance, and written since the counter was last told. */
  held: number;
  written: number;
  /** Time awake that is no whole row yet (ms). */
  awake: number;
  /** Written, and on the way to the counter. */
  telling: { readonly rows: number; readonly heard: Promise<void> } | null;
  /** The counter's last answer: when he may write again, 0 for now. Null until it has answered since the room woke. */
  answer: number | null;
  asking: Promise<void> | null;
  /** Rows spent on what goes on past a ceiling that the counter has not heard of, and whether it is being told. */
  spent: number;
  tellingSpent: boolean;
};

const isPaused = (account: Account): boolean => (account.answer ?? 0) > Date.now();

const owedBy = (account: Account): number =>
  account.written - account.held + (account.telling?.rows ?? 0);

// The whole rows of an account's time awake; the rest of it stays.
function takeWholeRows(account: Account): number {
  const rows = Math.floor(account.awake / MS_AWAKE_PER_ROW);
  account.awake -= rows * MS_AWAKE_PER_ROW;
  return rows;
}

type Storage = Pick<DurableObjectStorage, 'kv'> & {
  readonly sql?: Pick<SqlStorage, 'databaseSize'>;
};
const LAST_PAYER_KEY = 'rows-payer';

type RoomRowsHooks = {
  /**
   * Told what the counter answered: when a payer may write again, 0 for now. A room that sleeps forgets it, so whoever
   * hears it keeps it where it outlives the sleep.
   */
  readonly answered?: (payer: Payer, until: number) => void;
  /** The room fell quiet: what it left for then is written now, before the counters are told. */
  readonly quiet?: () => void;
  /** For the rest of the day not even what goes on past a ceiling goes on for this payer. */
  readonly stopped?: (payer: Payer) => void;
};

export class RoomRows {
  private readonly ledger: RowLedger | null;
  private readonly storage: Storage;
  private readonly accounts = new Map<string, Account>();
  private callOffRest: (() => void) | null = null;
  private resting = false;
  // Until when the time awake is charged to somebody (ms).
  private awakeUntil = 0;
  // Who wrote here last, whom the room's after-work is charged to.
  private last: Payer | null = null;
  private stored: string | null = null;
  private readonly begun = new WeakSet<RowTally>();
  // The most bytes this room held since it woke: somebody was charged for them, so what goes makes room again.
  private countedBytes = 0;
  private growthAwaited = false;

  private readonly hooks: RoomRowsHooks;

  constructor(ledger: RowLedger | null, storage: Storage, hooks: RoomRowsHooks = {}) {
    this.ledger = ledger;
    this.hooks = hooks;
    this.storage = storage;
    if (!ledger) return;
    this.countedBytes = this.keptBytes;
    const stored = storage.kv?.get(LAST_PAYER_KEY);
    this.stored = typeof stored === 'string' ? stored : null;
    this.last = Payer.read(this.stored);
  }

  /** Runs `work` for `payer`: every row it leads to, now or later, is charged to it. */
  run<T>(payer: Payer, work: () => T): T {
    return this.ledger ? underTally(this.tallyOf(payer), work) : work();
  }

  /**
   * Runs what a request asks of the room. `payer` is charged for the time it takes too: a room that waits for a slow
   * page of the web, or for an answer of the AI, is awake all the while.
   */
  async serve<T>(payer: Payer, work: () => Promise<T>): Promise<T> {
    const from = Date.now();
    try {
      return await this.run(payer, work);
    } finally {
      this.waited(payer, from);
    }
  }

  /** Runs the room's own after-work, for whoever wrote here last. */
  runAfterWork<T>(work: () => T): T {
    return this.run(this.last ?? Payer.house, work);
  }

  /**
   * The one way a room does something later: a timer that waits keeps it awake. Whoever is worked for pays for the time
   * nobody pays for yet.
   */
  readonly after: RoomTimer = (ms, work) => this.wait(this.workedFor(), ms, work);

  /** Something happened here: the room rests once nothing more did for `ROOM_RESTS_MS`. */
  stir(payer = this.workedFor()): void {
    if (this.resting) return;
    this.callOffRest?.();
    this.callOffRest = this.wait(payer, ROOM_RESTS_MS, () => void this.rest());
  }

  /** Lays the room's own tables. Their rows are the writer's, their bytes nobody's: he did not bring them. */
  layTables<T>(lay: () => T): T {
    const before = this.keptBytes;
    const laid = lay();
    this.countedBytes += Math.max(0, this.keptBytes - before);
    return laid;
  }

  /** Rows this room's storage wrote, for whoever is being worked for. */
  add(rows: number): void {
    if (!this.ledger || rows === 0) return;
    const tally = currentTally();
    this.charge(tally, rows);
    this.countGrowthSoon(tally);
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

  /**
   * `rows` spent on what goes on past a ceiling, such as frames that change nothing: told at once, so the room need not
   * stay awake for them. One call at a time; what comes meanwhile goes with the next.
   */
  spend(payer: Payer, rows: number): void {
    if (!this.ledger) return;
    const account = this.accountOf(payer);
    account.spent += rows;
    if (!account.tellingSpent) void this.tellSpent(account, this.ledger);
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
    this.callOffRest?.();
    this.callOffRest = null;
    await Promise.all([...this.accounts.values()].map((account) => this.tell(account)));
  }

  private workedFor(): Payer {
    return currentTally()?.payer ?? this.last ?? Payer.house;
  }

  private wait(payer: Payer, ms: number, work: () => void): () => void {
    const now = Date.now();
    const until = now + ms;
    const from = Math.max(now, this.awakeUntil);
    if (until > from) {
      this.awakeUntil = until;
      this.chargeAwake(payer, until - from);
    }
    const timer = setTimeout(work, ms);
    return () => clearTimeout(timer);
  }

  private async rest(): Promise<void> {
    // What is written now is told below, so it does not keep the room awake.
    this.resting = true;
    try {
      this.hooks.quiet?.();
    } finally {
      this.resting = false;
    }
    await this.settle();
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

  private charge(tally: RowTally | null, rows: number): void {
    if (tally) tally.add(rows);
    else this.addTo(this.last ?? Payer.house, rows);
  }

  private get keptBytes(): number {
    return this.storage.sql?.databaseSize ?? 0;
  }

  // What was written in one go is asked about once, right after it and still in its writer's name: the question costs
  // more than a small statement (20 microseconds). What the house adds is nobody's.
  private countGrowthSoon(tally: RowTally | null): void {
    if (this.growthAwaited) return;
    this.growthAwaited = true;
    queueMicrotask(() => {
      this.growthAwaited = false;
      const grown = this.keptBytes - this.countedBytes;
      if (grown <= 0) return;
      this.countedBytes += grown;
      const payer = tally?.payer ?? this.last ?? Payer.house;
      if (payer.group !== 'house') this.charge(tally, rowsToKeep(grown));
    });
  }

  private accountOf(payer: Payer): Account {
    const key = Payer.write(payer);
    const known = this.accounts.get(key);
    if (known) return known;
    const account: Account = {
      payer,
      held: 0,
      written: 0,
      awake: 0,
      telling: null,
      answer: null,
      asking: null,
      spent: 0,
      tellingSpent: false,
    };
    this.accounts.set(key, account);
    return account;
  }

  private addTo(payer: Payer, rows: number): void {
    if (payer.group !== 'house') this.last = payer;
    this.count(this.accountOf(payer), rows);
    this.stir(payer);
  }

  private count(account: Account, rows: number): void {
    account.written += rows;
    // After this turn, so a batch is told once and whole.
    if (account.written - account.held >= TOLD_AT_ONCE_ROWS && !account.telling)
      queueMicrotask(() => void this.tell(account));
  }

  private chargeAwake(payer: Payer, ms: number): void {
    if (!this.ledger) return;
    const account = this.accountOf(payer);
    account.awake += ms;
    const rows = takeWholeRows(account);
    if (rows > 0) this.count(account, rows);
  }

  // Told by itself: a request that wrote nothing leaves the room nothing else to tell, and no reason to stay awake.
  private waited(payer: Payer, from: number): void {
    const now = Date.now();
    const unpaid = now - Math.max(from, this.awakeUntil);
    if (!this.ledger || unpaid <= 0) return;
    this.awakeUntil = now;
    const account = this.accountOf(payer);
    account.awake += unpaid;
    if (account.awake >= WAIT_TOLD_AT_ONCE_MS) this.spend(payer, takeWholeRows(account));
  }

  // Rows for what is owed, for `rows` more, and to hold. One question at a time for a payer.
  private ask(account: Account, rows: number): Promise<void> {
    if (account.asking && rows === 0) return account.asking;
    const wanted = Math.max(rows + account.written - account.held, 0) + ROOM_HOLDS_ROWS;
    this.stir(account.payer);
    const takenFor = rows > 0 ? 'known' : 'change';
    const asking = this.ledger!.take(account.payer, wanted, takenFor).then((taken) => {
      if (taken.ok) account.held += wanted;
      account.answer = taken.ok ? 0 : taken.until;
      if (account.asking === asking) account.asking = null;
      this.hooks.answered?.(account.payer, account.answer);
    });
    account.asking = asking;
    return asking;
  }

  private async tellSpent(account: Account, ledger: RowLedger): Promise<void> {
    account.tellingSpent = true;
    while (account.spent > 0) {
      const rows = account.spent;
      account.spent = 0;
      const more = await ledger.spend(account.payer, rows);
      // A refusal of a minute is about rows that others hold, and may give back.
      if (!more.ok && more.until > Date.now() + HELD_PAUSE_MS) this.hooks.stopped?.(account.payer);
    }
    account.tellingSpent = false;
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
      this.stir(account.payer);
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
