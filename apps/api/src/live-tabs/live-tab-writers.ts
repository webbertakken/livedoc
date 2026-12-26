// Whose id a live tab's changes are under (docs/specs/006-document/kinds-outside-the-canvas.md "Whose id a change is
// under"). Yjs knows a change by its client's id and clock, and passes over what it holds already without a word, so
// a change under somebody else's next clock would make the room pass over what they write. The room therefore keeps
// whose each client id is, as its session was verified, and reads what an update writes over beside what it holds.
import type { AccessLevel } from '@livedoc/api-schema';
import { changeEnds, overlapsHeld, readChanges, type ChangesRead } from '@livedoc/live-updates';
import type { DocumentEnv } from '../types';
import type { LiveTabKind } from './live-tab-kind';
import { liveTabRevision } from './live-tab-revision';
import { storedUpdates } from './live-tab-store';

/** Who writes with a client id, as its table keeps them: their adder key, and the name and colour they wrote under. */
export type LiveTabWriter = { key: string; name: string | null; color: string | null };

/** The statement that gives a client id its writer: the first keeps it, and is named once they write under a name. */
export const writerStatement = (
  env: DocumentEnv,
  table: string,
  tabId: string,
  client: number,
  { key, name, color }: LiveTabWriter,
  now: number,
): D1PreparedStatement =>
  env.DOCUMENT_DB.prepare(
    `INSERT INTO ${table} (tab_id, client, author, name, color, first_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (tab_id, client) DO UPDATE SET name = excluded.name, color = excluded.color
       WHERE author = excluded.author AND name IS NULL AND excluded.name IS NOT NULL`,
  ).bind(tabId, client, key, name, color, now);

/** An update as it reached the room. */
export type LiveTabSending = {
  readonly update: Uint8Array;
  readonly level: AccessLevel;
  /** The sender's key on the document; null for a session without an identity. */
  readonly key: string | null;
  readonly name: string | null;
  readonly color: string | null;
  /** The socket it came by; none by the door. */
  readonly ws?: WebSocket;
};

/** An update is refused for a client id it is under: which, and why, for the log's fingerprint. */
export type IdTaken = {
  readonly client: number;
  readonly reason: 'another-writer' | 'held-otherwise' | 'refused-before';
};

type Place = { readonly documentId: string; readonly tabId: string };

/** Whose an id is, or null for nobody known; `named`: their name is kept with it. */
type Owner = { readonly key: string; readonly named: boolean } | null;

type KnownTab = {
  /** The revision `ends` was read at; null when it has to be read again. */
  rev: number | null;
  /** The first clock past each client's changes, those relayed and not stored yet among them. */
  ends: Map<number, number>;
  readonly owners: Map<number, Owner>;
  /** The socket that last wrote under each id since the room woke, and who it was. */
  readonly voices: Map<number, { ws: WebSocket; key: string | null }>;
  /**
   * The ids refused for what the room holds otherwise, each with who was: what they had on its way under it, by the
   * socket or the door, would land behind that other content.
   */
  readonly refused: Map<number, Set<string | WebSocket>>;
};

/** Who a sender is to the room: their key, or for a session without an identity its socket. */
const senderOf = ({ key, ws }: LiveTabSending): string | WebSocket | undefined => key ?? ws;

export class LiveTabWriters {
  private readonly kind: LiveTabKind;
  private readonly table: string;
  private readonly env: DocumentEnv;
  // What a tab's updates relayed and not stored yet make, or null for none.
  private readonly gathered: (tabId: string) => Uint8Array | null;
  // Whether a socket is still open.
  private readonly isHere: (ws: WebSocket) => boolean;
  private readonly tabs = new Map<string, KnownTab>();

  constructor(
    kind: LiveTabKind,
    table: string,
    env: DocumentEnv,
    gathered: (tabId: string) => Uint8Array | null,
    isHere: (ws: WebSocket) => boolean,
  ) {
    this.kind = kind;
    this.table = table;
    this.env = env;
    this.gathered = gathered;
    this.isHere = isHere;
  }

  /**
   * Whether the ids an update is under keep it out: why, or what it was read to add, for `take` once nothing else
   * refuses it.
   */
  async read(place: Place, sent: LiveTabSending): Promise<IdTaken | ChangesRead> {
    const { tabId } = place;
    const tab = await this.current(tabId);
    let held: Uint8Array | null = null;
    if (overlapsHeld(tab.ends, sent.update)) {
      held = await this.state(tabId);
      tab.ends = changeEnds(held);
    }
    const gone = this.kind.thinning ? 'same-in-place' : 'otherwise';
    const read = readChanges(tab.ends, sent.update, held, gone);
    const sender = senderOf(sent);
    for (const client of read.adds) {
      if (sender !== undefined && tab.refused.get(client)?.has(sender))
        return this.taken(place, sent, client, 'refused-before');
      if (!(await this.mayWriteUnder(tabId, tab, client, sent)))
        return this.taken(place, sent, client, 'another-writer');
    }
    for (const client of read.otherwise.keys()) {
      if (sender !== undefined)
        tab.refused.set(client, (tab.refused.get(client) ?? new Set()).add(sender));
      return this.taken(place, sent, client, 'held-otherwise');
    }
    return read;
  }

  /** The update is taken: each new id is its sender's from here on, kept before anybody else hears of it. */
  async take({ documentId, tabId }: Place, sent: LiveTabSending, read: ChangesRead): Promise<void> {
    const tab = await this.current(tabId);
    const { key, name, color, ws } = sent;
    const statements: D1PreparedStatement[] = [];
    const ends = changeEnds(sent.update);
    for (const client of read.adds) {
      const owner = await this.ownerOf(tabId, tab, client);
      const end = ends.get(client);
      const isNew = !owner && !tab.ends.has(client) && end !== undefined;
      const isTheirs = owner !== null && owner.key === key;
      if (key !== null && (isNew || (isTheirs && !owner.named && name !== null))) {
        const writer = { key, name, color };
        statements.push(writerStatement(this.env, this.table, tabId, client, writer, Date.now()));
        tab.owners.set(client, { key, named: name !== null });
      }
      // What is handed in for somebody else makes nobody its writer.
      if (owner && !isTheirs)
        console.warn(
          `${this.kind.tag} author-conflict document=${documentId} tab=${tabId} client=${client}`,
        );
      if (ws && (owner === null || isTheirs)) tab.voices.set(client, { ws, key });
      if (end !== undefined) tab.ends.set(client, Math.max(end, tab.ends.get(client) ?? 0));
    }
    if (statements.length > 0) await this.env.DOCUMENT_DB.batch(statements);
  }

  /** One update was stored: what is known of the tab holds it, unless anything else moved the tab meanwhile. */
  async stored(tabId: string, update: Uint8Array): Promise<void> {
    const tab = this.tabs.get(tabId);
    if (!tab || tab.rev === null) return;
    for (const [client, end] of changeEnds(update))
      tab.ends.set(client, Math.max(end, tab.ends.get(client) ?? 0));
    const rev = await liveTabRevision(this.env, this.kind, tabId);
    tab.rev = rev === tab.rev + 1 ? rev : null;
  }

  /** What was gathered of a tab was not stored: its state is read again before the next update. */
  notStored(tabId: string): void {
    const tab = this.tabs.get(tabId);
    if (tab) tab.rev = null;
  }

  /** The room holds no document any more. */
  forget(): void {
    this.tabs.clear();
  }

  // The tab as known, its state read when it has moved since: a replacement, a restore, a room that slept.
  private async current(tabId: string): Promise<KnownTab> {
    const known = this.tabs.get(tabId);
    // Any step that is no gathering has the gathered stored first, so nothing moves a tab that gathers.
    if (known && known.rev !== null && this.gathered(tabId)) return known;
    const rev = await liveTabRevision(this.env, this.kind, tabId);
    if (known?.rev === rev) return known;
    const ends = changeEnds(await this.state(tabId));
    const tab = known ?? { rev, ends, owners: new Map(), voices: new Map(), refused: new Map() };
    tab.rev = rev;
    tab.ends = ends;
    this.tabs.set(tabId, tab);
    return tab;
  }

  /** What the tab holds: what is stored, and what was relayed and is not stored yet. */
  private async state(tabId: string): Promise<Uint8Array> {
    const gathered = this.gathered(tabId);
    const stored = await storedUpdates(this.env, this.kind, tabId);
    return this.kind.state.merge(gathered ? [...stored, gathered] : stored);
  }

  private async ownerOf(tabId: string, tab: KnownTab, client: number): Promise<Owner> {
    const known = tab.owners.get(client);
    if (known !== undefined) return known;
    const row = await this.env.DOCUMENT_DB.prepare(
      `SELECT author, name FROM ${this.table} WHERE tab_id = ? AND client = ?`,
    )
      .bind(tabId, client)
      .first<{ author: string; name: string | null }>();
    const owner = row ? { key: row.author, named: row.name !== null } : null;
    // Nobody known may still become somebody, so only an owner is remembered.
    if (owner) tab.owners.set(client, owner);
    return owner;
  }

  /**
   * Whether the sender may write something new under this id. Its owner always may, and anyone under one nobody used.
   * A Participant may under no other. An Editor may hand in what the room lacks of somebody who is not here: their
   * page may be gone with the only other copy.
   */
  private async mayWriteUnder(
    tabId: string,
    tab: KnownTab,
    client: number,
    { level, key, ws }: LiveTabSending,
  ): Promise<boolean> {
    const owner = await this.ownerOf(tabId, tab, client);
    if (owner ? owner.key === key : !tab.ends.has(client)) return true;
    const voice = tab.voices.get(client);
    const isOwnVoice = voice !== undefined && voice.ws === ws;
    if (level !== 'edit') return owner === null && isOwnVoice;
    if (voice === undefined || isOwnVoice) return true;
    return !this.isHere(voice.ws) || (key !== null && voice.key === key);
  }

  private taken(
    { documentId, tabId }: Place,
    { level }: LiveTabSending,
    client: number,
    reason: IdTaken['reason'],
  ): IdTaken {
    console.warn(
      `${this.kind.tag} change-id-taken document=${documentId} tab=${tabId} level=${level} client=${client} reason=${reason}`,
    );
    return { client, reason };
  }
}
