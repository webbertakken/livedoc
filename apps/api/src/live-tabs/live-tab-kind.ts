// A live tab kind (docs/specs/006-document/kinds-outside-the-canvas.md "Live state"): a kind outside the canvas whose
// content is a live state of merged updates, stored by its room the same way for every kind. The kind declares only
// what is its own: its tab and frame kinds, its tables, how its updates merge, its sizes, limits and digest; and, where
// it has them, the level an update asks, what its state stands on, and how the state is replaced with its row.
import type { AccessLevel, CollabAnchor } from '@livedoc/api-schema';
import type { BlobKey, CollabIndexRows } from '@livedoc/document';
import type { LivePast } from '@livedoc/live-updates';
import type { DocumentEnv } from '../types';
import type { TrimLimits } from './live-tab-trimming';

/** A live tab's digest, read from its state when the outbox drains the tab. */
export type LiveTabDigest = {
  readonly characters: number;
  readonly words: number;
  readonly pages: number;
  readonly hasContent: boolean;
  readonly searchText: string;
  /** The gallery images its state places: its rows in the reference index (images.md "Reference index"). */
  readonly imageIds?: readonly string[];
  /** The blobs its state names besides its row's (a PDF's marks' pictures): what its tab holds of the blob store
   *  (blob-store.md "Holds and retention"). */
  readonly blobKeys?: readonly BlobKey[];
  /** Its rows in the collaboration index, authors as adder keys (inbox.md §2.7): a kind with comments. */
  readonly collab?: CollabIndexRows;
};

/**
 * The least level an update needs ("The level an update asks"); `not_your_mark`: it changes a PDF's mark its sender
 * does not own; or `unreadable`: it stands on changes the stored state lacks, so what it touches cannot be judged.
 */
export type LevelAsked = 'participate' | 'edit' | 'not_your_mark' | 'unreadable';

/** The kind's three tables in the room's SQLite: the updates log, the chunks it folds into, and the digest. */
export type LiveTabTables = {
  readonly updates: string;
  readonly chunks: string;
  readonly digest: string;
};

/** The version a replacement opens: why it was made, the version it restored, and whether it is kept for good. */
export type LiveTabOpening = {
  readonly reason: string;
  readonly restoredFrom?: string;
  readonly pinned?: boolean;
};

/** A replacement as its kind is asked to judge it ("Replacing a state with its row"). */
export type LiveTabReplacementAsked = {
  readonly env: DocumentEnv;
  readonly documentId: string;
  readonly tabId: string;
  /** The op as the client sent it. */
  readonly op: unknown;
  /** The tab's body as stored. */
  readonly tab: Readonly<Record<string, unknown>>;
  /** The stored state's updates. */
  readonly stored: readonly Uint8Array[];
  /** Who asks, as this document knows them; null without an identity. */
  readonly adderKey: string | null;
  /** The sender's server-verified level. */
  readonly level: AccessLevel;
  readonly now: number;
};

/** What the kind answers: why not, by name, or everything the room writes and tells in one step. */
export type LiveTabReplacement =
  | { readonly refusal: string }
  | {
      /** The tab's body as its row will hold it. */
      readonly tab: Readonly<Record<string, unknown>>;
      /** The state that stands on the new row, as one update; null for none. */
      readonly state: Uint8Array | null;
      /** The rows the kind keeps of what was replaced, written in the same transaction. */
      readonly statements: readonly D1PreparedStatement[];
      /** What everyone hears once it is written, in order. */
      readonly told: readonly Readonly<Record<string, unknown>>[];
      /** The log's fingerprint, its name first. */
      readonly log: string;
      /** What the kind does once it is written and told, outside the transaction; it logs its own failures. */
      readonly after?: () => Promise<void>;
      /**
       * The version the replacement opens, for a versioned kind (docs/specs/035-pdf-documents/version-history.md
       * "Across a replacement"): why, the version restored, and whether it is kept for good.
       */
      readonly opening: LiveTabOpening;
    };

export type LiveTabReplace = {
  /** The op kind a replacement is asked with. */
  readonly op: string;
  /** The tab a client's op names, or null when the op is no replacement at all. */
  readonly tabIdOf: (op: unknown) => string | null;
  readonly judge: (asked: LiveTabReplacementAsked) => Promise<LiveTabReplacement>;
};

/** Where a kind's comment threads anchor in the collaboration index, and the outbox's line naming them (inbox.md
 *  §2.7): a text document's on its writing, a PDF's on its marks. */
export type LiveTabThreads = {
  readonly anchor: Extract<CollabAnchor, 'text' | 'mark'>;
  readonly log: 'text-threads' | 'pdf-threads';
};

export type LiveTabKind = {
  /** The tab kind, as a tab's body names it (`kind`). */
  readonly tabKind: string;
  /** The op kind of its frames; a refusal is told as `<frame>-refused`. */
  readonly frame: string;
  /** The tag its logs open with (`[text-document]`). */
  readonly tag: string;
  readonly tables: LiveTabTables;
  /**
   * The table keeping whose each client id is ("Whose id a change is under"); null only for a kind whose updates are
   * not Yjs's.
   */
  readonly writers: string | null;
  readonly state: {
    /** How the state and its updates are read without what was deleted. */
    readonly past: typeof LivePast;
    /** Every update merged into one, in order. */
    readonly merge: (updates: readonly Uint8Array[]) => Uint8Array;
    /** The bytes are one update of the kind. */
    readonly decodes: (update: Uint8Array) => boolean;
    /** How many characters the update inserts (deletions not counted). */
    readonly insertedCharacters: (update: Uint8Array) => number;
    /** The digest of the state the updates make. */
    readonly digest: (updates: readonly Uint8Array[]) => LiveTabDigest;
    /**
     * Whether anything was ever written in the state the updates make, taken out since or not: what its versions can
     * bring back, so the empty document clean-up leaves it (docs/specs/013-workspace/empty-document-cleanup.md).
     */
    readonly everWritten: (updates: readonly Uint8Array[]) => boolean;
    /**
     * The gallery images an update places, read from it alone: added to the tab's references as it is stored, before
     * it is relayed (docs/specs/009-elements/images.md "A live tab's references"). A kind placing no images has none.
     */
    readonly placedImages?: (update: Uint8Array) => readonly string[];
    /**
     * The level `update` asks on the state `stored` makes, for the tab whose body is `tab`. Read for a
     * Participant's update only; a kind that declares none asks an Editor for every update. `sender`: the adder key
     * its session holds (share-roles.md "Integrity"), none for a session without an identity.
     */
    readonly asks?: (
      stored: readonly Uint8Array[],
      update: Uint8Array,
      tab: Readonly<Record<string, unknown>>,
      sender: { readonly adderKey: string | null },
    ) => LevelAsked;
    /**
     * Whether the update writes comment threads and nothing else: all a locked tab takes, from anyone
     * (docs/specs/006-document/locked-tabs.md "What a lock leaves").
     */
    readonly threadsAlone: (
      stored: readonly Uint8Array[],
      update: Uint8Array,
      tab: Readonly<Record<string, unknown>>,
    ) => boolean | 'unreadable';
  };
  readonly sizes: {
    /** A chunk row's bytes, under the room's row cap. */
    readonly chunkBytes: number;
    /** The log's bytes and updates before compaction folds it. */
    readonly logBytes: number;
    readonly logUpdates: number;
    /** A relayed frame's base64 characters; a bigger posted update is relayed as the tab's `stale`. */
    readonly frameChars: number;
  };
  /** Who may see its versions: its version doors ask it, and every reader's state and updates. */
  readonly versions: LiveTabVersionsSeen;
  /**
   * For a kind whose state is thinned as it is compacted ("Thinning"): the bytes from which it is, its versions'
   * table, and the table of the deletions each open notification window began with. A kind keeping its whole history
   * declares none.
   */
  readonly thinning?: {
    readonly fromBytes: number;
    readonly versions: string;
    readonly windows: string;
    /** Where the thinned state is still too large, old versions go with their text (live-tab-trimming.ts). */
    readonly trim?: TrimLimits;
  };
  /** An update past these is refused whole. */
  readonly caps: LiveTabCaps;
  /**
   * What the tab's row says its state stands on ("What a state stands on"): a frame made on anything else is
   * refused. A kind whose state stands on nothing but itself declares none.
   */
  readonly standsOn?: (tab: Readonly<Record<string, unknown>>) => string | null;
  /** How the state is replaced together with its row, where the kind allows it. */
  readonly replace?: LiveTabReplace;
  /** Its comment threads' anchor and line, where its digest gives rows to the collaboration index. */
  readonly threads?: LiveTabThreads;
};

/** The limits an update is checked against. */
export type LiveTabCaps = { readonly characters: number; readonly stateBytes: number };

/**
 * Who may see the versions of the kind's tabs, so may hold the deleted words they are drawn from ("What a reader
 * receives of the past"). `editorsAlone`: the roots no version shows, whose deleted content is for Editors alone.
 */
export type LiveTabVersionsSeen = {
  readonly seenFrom: AccessLevel;
  readonly editorsAlone?: readonly string[];
};

/** Why an update was refused by a limit. */
export type LiveTabLimit = 'characters' | 'state';

const IDENTIFIER = /^[a-z][a-z0-9_]*$/;

/** A kind as declared, its table names checked: they are written into SQL. */
export function liveTabKind(kind: LiveTabKind): LiveTabKind {
  for (const table of [...Object.values(kind.tables), ...(kind.writers ? [kind.writers] : [])])
    if (!IDENTIFIER.test(table))
      throw new Error(`live tab kind ${kind.tabKind}: bad table ${table}`);
  return kind;
}
