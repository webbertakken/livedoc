// Who changed what in a versioned live tab (docs/specs/034-text-documents/live-editing-and-storage.md "Who changed
// what"; docs/specs/035-pdf-documents/version-history.md "What a version is"): each Yjs client id's writer, under their
// adder key and the name and colour they wrote under, as the room settles it before it relays (live-tabs/
// live-tab-writers.ts); and the deletions each sender made since the last version, which the next version takes, and the
// tab's last edit, written after the update is stored, never in its way: the caller logs a failure and the edit stands.
import type { TextDocumentLastEditDto, VersionEditorDto } from '@livedoc/api-schema';
import { VersionSnapshots } from '@livedoc/live-updates';
import { fromBlob, toBlob } from '../db/blob';
import type { DocumentEnv } from '../types';
import { writerStatement } from '../live-tabs/live-tab-writers';
import type { VersionTables } from './version-rows';

/** The sender of an update as the room knows them: their key (null: none), and their presence's name and colour. */
export type VersionAuthor = VersionEditorDto;

type ClientRow = { client: number; author: string; name: string | null; color: string | null };

export class LiveTabAuthors {
  private readonly env: DocumentEnv;
  private readonly tables: VersionTables;
  private readonly now: () => number;

  constructor(env: DocumentEnv, tables: VersionTables, now: () => number) {
    this.env = env;
    this.tables = tables;
    this.now = now;
  }

  private async clientRows(tabId: string): Promise<ClientRow[]> {
    const { results } = await this.env.DOCUMENT_DB.prepare(
      `SELECT client, author, name, color FROM ${this.tables.clients} WHERE tab_id = ?`,
    )
      .bind(tabId)
      .all<ClientRow>();
    return results ?? [];
  }

  /**
   * Gives the client ids of an update the room made itself to whoever asked for it (a restore). What a session sends
   * says nothing here: whose its ids are is settled before it is relayed (live-tabs/live-tab-writers.ts).
   */
  async claim(
    tabId: string,
    update: Uint8Array,
    { key, name, color }: VersionAuthor,
  ): Promise<void> {
    const { clients } = VersionSnapshots.writtenBy(update);
    if (key === null || clients.length === 0) return;
    await this.env.DOCUMENT_DB.batch(
      clients.map((client) =>
        writerStatement(
          this.env,
          this.tables.clients,
          tabId,
          client,
          { key, name, color },
          this.now(),
        ),
      ),
    );
  }

  /** Records an update as its tab's last edit, and its deletions under its sender's key. */
  async record(
    { tabId }: { documentId: string; tabId: string },
    update: Uint8Array,
    author: VersionAuthor,
  ): Promise<void> {
    const { key } = author;
    // The tab's last edit, whoever sent it.
    await this.env.DOCUMENT_DB.prepare(
      `INSERT INTO ${this.tables.lastEdits} (tab_id, at, author, name, color) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (tab_id) DO UPDATE SET at = excluded.at, author = excluded.author, name = excluded.name,
         color = excluded.color`,
    )
      .bind(tabId, this.now(), key, author.name, author.color)
      .run();
    if (key === null) return;
    const deletions = VersionSnapshots.deletionsOf(update);
    const db = this.env.DOCUMENT_DB;
    if (deletions.clients.size > 0) {
      const pending = await db
        .prepare(
          `SELECT deletions FROM ${this.tables.pendingDeletions} WHERE tab_id = ? AND author = ?`,
        )
        .bind(tabId, key)
        .first<{ deletions: unknown }>();
      const merged = pending
        ? VersionSnapshots.union([
            VersionSnapshots.decodeDeletions(fromBlob(pending.deletions)),
            deletions,
          ])
        : deletions;
      await db
        .prepare(
          `INSERT INTO ${this.tables.pendingDeletions} (tab_id, author, deletions) VALUES (?, ?, ?)
             ON CONFLICT (tab_id, author) DO UPDATE SET deletions = excluded.deletions`,
        )
        .bind(tabId, key, toBlob(VersionSnapshots.encodeDeletions(merged)))
        .run();
    }
  }

  /** When the tab's newest update was stored and who sent it; null before any. */
  async lastEdit(tabId: string): Promise<TextDocumentLastEditDto | null> {
    const row = await this.env.DOCUMENT_DB.prepare(
      `SELECT at, author, name, color FROM ${this.tables.lastEdits} WHERE tab_id = ?`,
    )
      .bind(tabId)
      .first<{ at: number; author: string | null; name: string | null; color: string | null }>();
    return row
      ? { at: row.at, editor: { key: row.author, name: row.name, color: row.color } }
      : null;
  }

  /** Every client id's author, by client id. */
  async clients(tabId: string): Promise<Map<number, VersionAuthor>> {
    const rows = await this.clientRows(tabId);
    return new Map(rows.map((r) => [r.client, { key: r.author, name: r.name, color: r.color }]));
  }
}
