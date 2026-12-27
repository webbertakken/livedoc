// A room's keeper of a versioned live tab kind's versions (docs/specs/034-text-documents/live-editing-and-storage.md
// "Versions"; docs/specs/035-pdf-documents/version-history.md): it records who wrote each stored update, takes an
// automatic version when a window of edits ends, thins, names and restores; and, for a kind whose state is replaced
// with its row, opens a version on each replacement. Every method runs on the room's write queue; `stored` and
// `replaced` never throw, so nothing here ever stands in an edit's way.
import type { VersionEditorDto } from '@livedoc/api-schema';
import { VersionSnapshots } from '@livedoc/live-updates';
import { base64OfBytes } from '@livedoc/text-documents';
import { fromBlob } from '../db/blob';
import { isTabLocked } from '../db/locked-tabs';
import type { DocumentEnv } from '../types';
import type { LiveTabKind } from '../live-tabs/live-tab-kind';
import { LiveTabAuthors, type VersionAuthor } from './version-authors';
import {
  putVersionStatement,
  rowBytes,
  snapshotAt,
  versionRows,
  type VersionKind,
  type VersionRow,
  type VersionTables,
} from './version-rows';
import { thinningStatements } from './version-thinning-apply';

/** Where a version is taken: the document and its tab. */
export type VersionPlace = { readonly documentId: string; readonly tabId: string };

export type VersionWriteError =
  'version_not_found' | 'named_versions_full' | 'version_signed' | 'blob_missing' | 'tab_locked';
export type VersionWrite =
  | { readonly ok: true; readonly version: VersionRow }
  | { readonly ok: false; readonly error: VersionWriteError };

/** The window of edits since a tab's last version, kept in the room's memory. */
type VersionWindow = { since: number; updates: number };

export type VersionCaps = {
  readonly everyMs: number;
  readonly everyUpdates: number;
  readonly keepAllDays: number;
  readonly autoMax: number;
  readonly maxBytes: number;
  readonly namedMax: number;
  readonly rowBytes: number;
};

/** What a tab's live changes stand on now: their term, and the row's file (none for a kind that names none). */
export type VersionStanding = { readonly term: number; readonly blob: string | null };

/** A kind's versions: where they are kept, how they are limited, and what is its own. */
export type VersionedLiveTab = {
  readonly kind: Pick<LiveTabKind, 'tag' | 'state'>;
  readonly tables: VersionTables;
  readonly caps: VersionCaps;
  /** A client the state is seeded by, never anyone's edit; null for none. */
  readonly seedClient: number | null;
  /** The one update that makes the state read as an encoded snapshot of it, threads untouched; null when it does. */
  readonly restoreUpdate: (
    stored: readonly Uint8Array[],
    snapshot: Uint8Array,
  ) => Uint8Array | null;
  /** The term and file the tab stands on now. */
  readonly standing: (env: DocumentEnv, place: VersionPlace) => Promise<VersionStanding>;
};

/** A replacement of the state with its row, as the room tells the keeper once it is written. */
export type VersionOpening = {
  /** The state's updates before the replacement, the term it ended. */
  readonly before: readonly Uint8Array[];
  readonly reason: string;
  readonly by: VersionAuthor;
  /** The version a restore brought back, for one; else none. */
  readonly restoredFrom?: string;
  /** Named for good, its name the reader's to say ("Signed by <name>, <date>"). */
  readonly pinned?: boolean;
};

export type RoomVersionsDeps = {
  readonly env: DocumentEnv;
  readonly versioned: VersionedLiveTab;
  /** The tab's stored updates. */
  readonly storedUpdates: (tabId: string) => Promise<Uint8Array[]>;
  /** Stores one update and relays it to everyone, on the write queue the caller is already on. */
  readonly storeUpdate: (place: VersionPlace, update: Uint8Array) => Promise<void>;
  /**
   * Restores a version of an earlier term by replacing the state with its row, on the write queue the caller is
   * already on; null once written, else why not. None for a kind whose state is never replaced.
   */
  readonly restoreEarlier?: (
    place: VersionPlace,
    version: VersionRow,
    by: VersionAuthor,
  ) => Promise<VersionWriteError | null>;
  readonly now?: () => number;
  readonly newId?: () => string;
  /** The room's storage, where a window's start outlives the room's memory. */
  readonly kv?: () => Pick<SyncKvStorage, 'get' | 'put' | 'delete'> | undefined;
};

type Taking = {
  readonly kind: VersionKind;
  readonly name?: string | null;
  readonly by?: VersionAuthor | null;
  readonly restoredFrom?: string | null;
  readonly reason?: string | null;
  readonly pinned?: boolean;
  /** The editors, where the room knows them otherwise (a replacement's, from the term it ended). */
  readonly editors?: readonly VersionEditorDto[];
  readonly trigger: 'time' | 'updates' | 'named' | 'restore' | 'restored' | 'replaced';
};

const windowKey = (tabId: string): string => `versions:window:${tabId}`;

// An encoded state vector holding nothing: what came before a term's first version.
const NO_STATE_VECTOR = Uint8Array.of(0);

const errorName = (error: unknown): string => (error instanceof Error ? error.name : 'unknown');

export class RoomLiveTabVersions {
  private readonly deps: RoomVersionsDeps;
  private readonly versioned: VersionedLiveTab;
  private readonly tag: string;
  private readonly now: () => number;
  private readonly newId: () => string;
  private readonly authors: LiveTabAuthors;
  private readonly windows = new Map<string, VersionWindow>();

  constructor(deps: RoomVersionsDeps) {
    this.deps = deps;
    this.versioned = deps.versioned;
    this.tag = deps.versioned.kind.tag;
    this.now = deps.now ?? Date.now;
    this.newId = deps.newId ?? (() => crypto.randomUUID());
    this.authors = new LiveTabAuthors(deps.env, deps.versioned.tables, this.now);
  }

  private rows(tabId: string): Promise<VersionRow[]> {
    return versionRows(this.deps.env, this.versioned.tables, tabId);
  }

  /** After an update is stored: who wrote it, and a version when its window ends. Never throws. */
  async stored(place: VersionPlace, update: Uint8Array, author: VersionAuthor): Promise<void> {
    const where = `document=${place.documentId} tab=${place.tabId}`;
    try {
      await this.authors.record(place, update, author);
    } catch (error) {
      console.warn(`${this.tag} author-record-failed ${where} error=${errorName(error)}`);
    }
    try {
      const trigger = this.counted(place);
      if (trigger) await this.take(place, { kind: 'automatic', trigger });
    } catch (error) {
      console.warn(`${this.tag} version-failed ${where} error=${errorName(error)}`);
    }
  }

  /** Counts an update into its tab's window; names what ends it, closing it, or null while it stays open. */
  private counted(place: VersionPlace): 'updates' | 'time' | null {
    const now = this.now();
    const window = this.windows.get(place.tabId) ?? this.openWindow(place, now);
    window.updates += 1;
    const { caps } = this.versioned;
    const trigger =
      window.updates >= caps.everyUpdates
        ? 'updates'
        : now - window.since >= caps.everyMs
          ? 'time'
          : null;
    if (trigger) this.closeWindow(place.tabId);
    else this.windows.set(place.tabId, window);
    return trigger;
  }

  /**
   * After the state was replaced with its row (version-history.md "Across a replacement"): a version of the new state,
   * opening its term, with the replacement's reason, taken by its sender; its editors who wrote since the term's last
   * version before it, and the sender. Never throws.
   */
  async replaced(place: VersionPlace, opening: VersionOpening): Promise<void> {
    const where = `document=${place.documentId} tab=${place.tabId}`;
    try {
      const rows = await this.rows(place.tabId);
      const standing = await this.versioned.standing(this.deps.env, place);
      // The term just ended is the one before this: its newest version, and what was written since.
      const ended = rows.filter((r) => r.term < standing.term).at(-1);
      const before = this.versioned.kind.state.merge(opening.before);
      const pending = await this.pendingDeletions(place.tabId);
      const editors = await this.editorsSince(
        place.tabId,
        ended && ended.term === standing.term - 1 ? ended.stateVector : undefined,
        VersionSnapshots.stateOf(before).stateVector,
        pending,
      );
      const by = opening.by;
      if (by.key !== null && !editors.some((e) => e.key === by.key)) editors.push(by);
      this.closeWindow(place.tabId);
      await this.take(place, {
        kind: opening.pinned ? 'named' : 'automatic',
        by,
        reason: opening.reason,
        restoredFrom: opening.restoredFrom ?? null,
        pinned: opening.pinned ?? false,
        editors,
        trigger: 'replaced',
      });
    } catch (error) {
      console.warn(`${this.tag} version-failed ${where} error=${errorName(error)}`);
    }
  }

  /** Takes a version of the state now, then thins; null when its row would pass the room's row cap. */
  private async take(place: VersionPlace, taking: Taking): Promise<VersionRow | null> {
    const { env } = this.deps;
    const { tables, caps } = this.versioned;
    const { tabId } = place;
    const started = this.now();
    const rows = await this.rows(tabId);
    const standing = await this.versioned.standing(env, place);
    const inTerm = rows.filter((r) => r.term === standing.term);
    const state = this.versioned.kind.state.merge(await this.deps.storedUpdates(tabId));
    const { stateVector, deletions } = VersionSnapshots.stateOf(state);
    const added = VersionSnapshots.addedBytes(
      deletions,
      inTerm.map((r) => r.deletions),
    );
    const pending = taking.editors
      ? new Map<string, Uint8Array>()
      : await this.pendingDeletions(tabId);
    const editors =
      taking.editors ??
      (await this.editorsSince(tabId, inTerm.at(-1)?.stateVector, stateVector, pending));
    const deletedBy = Object.fromEntries(
      [...pending].map(([key, bytes]) => [key, base64OfBytes(bytes)]),
    );
    const row: VersionRow = {
      tabId,
      seq: (rows.at(-1)?.seq ?? 0) + 1,
      id: this.newId(),
      kind: taking.kind,
      name: taking.name ?? null,
      takenAt: this.now(),
      takenBy: taking.by ?? null,
      restoredFrom: taking.restoredFrom ?? null,
      stateVector,
      deletions: added,
      editors: [...editors],
      deletedBy,
      bytes: 0,
      term: standing.term,
      blob: standing.blob,
      reason: taking.reason ?? null,
      pinned: taking.pinned ?? false,
    };
    const sized = { ...row, bytes: rowBytes(row) };
    const where = `document=${place.documentId} tab=${tabId}`;
    if (sized.bytes > caps.rowBytes) {
      console.warn(`${this.tag} version-too-large ${where} bytes=${sized.bytes}`);
      return null;
    }
    const thinning = thinningStatements(
      env,
      { tables, tag: this.tag },
      [...rows, sized],
      this.now(),
      caps,
      where,
    );
    await env.DOCUMENT_DB.batch([
      putVersionStatement(env, tables, sized),
      env.DOCUMENT_DB.prepare(`DELETE FROM ${tables.pendingDeletions} WHERE tab_id = ?`).bind(
        tabId,
      ),
      ...thinning,
    ]);
    console.info(
      `${this.tag} version-taken ${where} version=${sized.id} kind=${sized.kind} trigger=${taking.trigger} bytes=${sized.bytes} ms=${this.now() - started}`,
    );
    return sized;
  }

  /** The tab's window, taken up where the room slept or was deployed, else begun now and kept. */
  private openWindow({ documentId, tabId }: VersionPlace, now: number): VersionWindow {
    const kv = this.deps.kv?.();
    const kept = kv?.get(windowKey(tabId));
    if (typeof kept === 'number') return { since: kept, updates: 0 };
    kv?.put(windowKey(tabId), now);
    console.info(`${this.tag} version-window document=${documentId} tab=${tabId}`);
    return { since: now, updates: 0 };
  }

  private closeWindow(tabId: string): void {
    this.windows.delete(tabId);
    this.deps.kv?.()?.delete(windowKey(tabId));
  }

  private async pendingDeletions(tabId: string): Promise<Map<string, Uint8Array>> {
    const { results } = await this.deps.env.DOCUMENT_DB.prepare(
      `SELECT author, deletions FROM ${this.versioned.tables.pendingDeletions} WHERE tab_id = ?`,
    )
      .bind(tabId)
      .all<{ author: string; deletions: unknown }>();
    return new Map((results ?? []).map((r) => [r.author, fromBlob(r.deletions)]));
  }

  /** Who wrote since the version before: the authors of every client that wrote, and of every pending deletion. */
  private async editorsSince(
    tabId: string,
    before: Uint8Array | undefined,
    after: Uint8Array,
    pending: ReadonlyMap<string, Uint8Array>,
  ): Promise<VersionEditorDto[]> {
    const clients = await this.authors.clients(tabId);
    const { seedClient } = this.versioned;
    const wrote = VersionSnapshots.advanced(before ?? NO_STATE_VECTOR, after).filter(
      (client) => client !== seedClient,
    );
    const byKey = new Map<string | null, VersionEditorDto>();
    for (const client of wrote) {
      const author = clients.get(client) ?? { key: null, name: null, color: null };
      if (!byKey.has(author.key)) byKey.set(author.key, author);
    }
    const named = [...clients.values()];
    for (const key of pending.keys())
      if (!byKey.has(key))
        byKey.set(key, named.find((a) => a.key === key) ?? { key, name: null, color: null });
    return [...byKey.values()];
  }

  /** Names one version; an empty name makes it automatic again. */
  async name(
    place: VersionPlace,
    versionId: string,
    name: string | null,
    by: VersionAuthor,
  ): Promise<VersionWrite> {
    const rows = await this.rows(place.tabId);
    const target = rows.find((r) => r.id === versionId);
    if (!target) return { ok: false, error: 'version_not_found' };
    return this.named(place, rows, target, name, by);
  }

  /** Names the current version: the newest when nothing changed since it, else a version of now. */
  async nameCurrent(
    place: VersionPlace,
    name: string | null,
    by: VersionAuthor,
  ): Promise<VersionWrite> {
    const rows = await this.rows(place.tabId);
    const standing = await this.versioned.standing(this.deps.env, place);
    const state = this.versioned.kind.state.merge(await this.deps.storedUpdates(place.tabId));
    const newest = rows.at(-1);
    const now = VersionSnapshots.stateOf(state).stateVector;
    const current =
      newest && newest.term === standing.term && VersionSnapshots.sameState(newest.stateVector, now)
        ? newest
        : null;
    return this.named(place, rows, current, name, by);
  }

  private async named(
    place: VersionPlace,
    rows: readonly VersionRow[],
    target: VersionRow | null,
    name: string | null,
    by: VersionAuthor,
  ): Promise<VersionWrite> {
    const { env } = this.deps;
    const { tables, caps } = this.versioned;
    // A version kept for good keeps a name of the reader's: it is renamed, never unnamed.
    if (target?.pinned && name === null) return { ok: false, error: 'version_signed' };
    const named = rows.filter((r) => r.kind === 'named' && !r.pinned).length;
    if (name !== null && target?.kind !== 'named' && named >= caps.namedMax)
      return { ok: false, error: 'named_versions_full' };
    const where = `document=${place.documentId} tab=${place.tabId}`;
    if (!target) {
      // Nothing to unname: the current version has no version yet.
      if (name === null) return { ok: false, error: 'version_not_found' };
      const taken = await this.take(place, { kind: 'named', name, by, trigger: 'named' });
      if (!taken) return { ok: false, error: 'version_not_found' };
      console.info(`${this.tag} version-named ${where} version=${taken.id}`);
      return { ok: true, version: taken };
    }
    const renamed: VersionRow = {
      ...target,
      kind: name === null ? 'automatic' : 'named',
      name,
    };
    await env.DOCUMENT_DB.batch([putVersionStatement(env, tables, renamed)]);
    console.info(`${this.tag} version-named ${where} version=${renamed.id}`);
    return { ok: true, version: renamed };
  }

  /**
   * Restores a version. In the current term: an automatic version of now first, then one change by the restorer that
   * makes the state read as it, stored and relayed, then a version of the result, restored from it. In an earlier
   * term: the kind replaces the state with its row, which opens a version restored from it. Nothing is restored over a
   * locked tab (docs/specs/006-document/locked-tabs.md).
   */
  async restore(place: VersionPlace, versionId: string, by: VersionAuthor): Promise<VersionWrite> {
    const { env } = this.deps;
    const started = this.now();
    const rows = await this.rows(place.tabId);
    const index = rows.findIndex((r) => r.id === versionId);
    if (index < 0) return { ok: false, error: 'version_not_found' };
    if (await isTabLocked(env, place.documentId, place.tabId)) {
      console.warn(
        `${this.tag} version-restore-refused document=${place.documentId} tab=${place.tabId} name=tab_locked`,
      );
      return { ok: false, error: 'tab_locked' };
    }
    const target = rows[index]!;
    const standing = await this.versioned.standing(env, place);
    const where = `document=${place.documentId} tab=${place.tabId}`;
    if (target.term !== standing.term) {
      const restoreEarlier = this.deps.restoreEarlier;
      if (!restoreEarlier) return { ok: false, error: 'version_not_found' };
      const refused = await restoreEarlier(place, target, by);
      if (refused) return { ok: false, error: refused };
      const opened = (await this.rows(place.tabId)).at(-1)!;
      console.info(
        `${this.tag} version-restored ${where} from=${versionId} to=${opened.id} earlier=true ms=${this.now() - started}`,
      );
      return { ok: true, version: opened };
    }
    // Read before a version of now is taken, whose thinning may let an old automatic one go.
    const snapshot = snapshotAt(rows, index);
    const stored = await this.deps.storedUpdates(place.tabId);
    const state = this.versioned.kind.state.merge(stored);
    const newest = rows.filter((r) => r.term === standing.term).at(-1)!;
    if (
      !VersionSnapshots.sameState(newest.stateVector, VersionSnapshots.stateOf(state).stateVector)
    )
      await this.take(place, { kind: 'automatic', trigger: 'restore' });
    const update = this.versioned.restoreUpdate(stored, snapshot);
    if (!update) {
      // The state already reads as the version: nothing to change, nothing more to keep.
      const current = (await this.rows(place.tabId)).at(-1)!;
      console.info(
        `${this.tag} version-restored ${where} from=${versionId} to=${current.id} earlier=false bytes=0 ms=${this.now() - started}`,
      );
      return { ok: true, version: current };
    }
    await this.deps.storeUpdate(place, update);
    const recorded = async () => {
      await this.authors.claim(place.tabId, update, by);
      await this.authors.record(place, update, by);
    };
    await recorded().catch((error: unknown) => {
      console.warn(`${this.tag} author-record-failed ${where} error=${errorName(error)}`);
    });
    const result = await this.take(place, {
      kind: 'automatic',
      by,
      restoredFrom: versionId,
      trigger: 'restored',
    });
    this.closeWindow(place.tabId);
    const answered = result ?? (await this.rows(place.tabId)).at(-1)!;
    console.info(
      `${this.tag} version-restored ${where} from=${versionId} to=${answered.id} earlier=false bytes=${update.byteLength} ms=${this.now() - started}`,
    );
    return { ok: true, version: answered };
  }

  /** When the tab's newest update was stored and who sent it. */
  lastEdit(tabId: string) {
    return this.authors.lastEdit(tabId);
  }

  /** Every Yjs client's writer. */
  clients(tabId: string) {
    return this.authors.clients(tabId);
  }
}
