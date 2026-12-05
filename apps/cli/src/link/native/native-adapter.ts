// The adapter contract (docs/specs/027-repositories/native-files.md; plans' blueprint "Interfaces and contracts"):
// the shared sync layer knows no kind; each kind that is written as a native file says, through its adapter, which
// tab kind it writes, its extensions, which extension a tab takes under a link, and how its bytes are read at the
// revision they were written from; which files of the repository it adopts, and how it makes their documents; and how
// a changed file goes back: whole, or merged by its text.

import type { VerbContext } from '@livedoc/agent-verbs';
import type { TabKind } from '@livedoc/document';
import type { LinkFile } from '../link-file';

/** A native tab, addressed. */
export type NativeTabRef = { documentId: string; tabId: string };

/**
 * A native file's bytes and the revision of the tab they hold; `lacks`: how many changes in LiveDoc the bytes do not
 * hold, where the kind could not write them in (a PDF the command line cannot bake).
 */
export type NativeBytes = { bytes: Uint8Array<ArrayBuffer>; rev: number; lacks?: number };

/** A file of the repository to adopt, and where its document goes (native-files.md "Adopting files"). */
export type AdoptInput = {
  fileName: string;
  name: string;
  bytes: Uint8Array;
  placement: { teamId: string | null; folderId: string };
};

/**
 * A changed file sent back whole: the revision it was written from (null: whatever LiveDoc holds now), its path (as the
 * replies on threads it keeps name it), whether it is taken (`--take file`: its threads replace LiveDoc's), and why.
 */
export type SendInput = {
  bytes: Uint8Array;
  baseRev: number | null;
  path: string;
  take: boolean;
  summary: string;
};

/** Sent; or the tab moved past `baseRev`; or the api's refusal in its words (a file that does not read). */
export type Sent =
  | {
      ok: true;
      threadsResolved: number;
      threadsRemoved: number;
      repliesRemoved: RemovedReply[];
      conflicts: MergeConflict[];
    }
  | { ok: false; stale: true }
  | { ok: false; stale: false; status: number; message: string };

/** A file changed on both sides, merged by its text: the base it was last written as (null: none found), its path. */
export type MergeInput = {
  bytes: Uint8Array;
  base: Uint8Array | null;
  path: string;
  summary: string;
};

/** A reply the file removed, gone from LiveDoc too: its author and first words, for the report. */
export type RemovedReply = { author: string; words: string };

/**
 * A change of the file a merge does not apply, by kind, with where it is when it has a place: a text document's
 * paragraph (`¶4`), a spreadsheet's sheet or cell (`Data`, `Data!B2`).
 */
export type UnappliedItem = { kind: string; at?: string };

/**
 * A stretch both changed differently: where LiveDoc holds its note (a paragraph, `¶3`, or a cell, `Data!B2`), and
 * what of it clashed: a paragraph's text, formatting, table or comment, or a spreadsheet's cell.
 */
export type MergeConflict = {
  at: string;
  kind: 'text' | 'formatting' | 'table' | 'comment' | 'cell';
};

/** Merged (each conflict by LiveDoc's paragraph, each change not applied); or the api's refusal in its words. */
export type Merged =
  | {
      ok: true;
      conflicts: MergeConflict[];
      unapplied: UnappliedItem[];
      baseless: boolean;
      threadsResolved: number;
      repliesRemoved: RemovedReply[];
    }
  | { ok: false; status: number; message: string };

/** The document made, or the api's refusal in its words (nothing made). */
export type Adopted =
  { ok: true; documentId: string; tabId: string } | { ok: false; message: string };

export type NativeAdapter = {
  // What the adapter writes, by name, in logs.
  readonly kind: string;
  // How the report names what a file reads as (`a text document`, `a PDF document`).
  readonly noun: string;
  // What a merge of its files merges, as the sync's report says it (`its text`, `its cells`); null for a kind changed
  // whole, which merges nothing.
  readonly merges: string | null;
  // The tab kind whose native tab makes a document this adapter's.
  readonly tabKind: TabKind;
  // Every extension it may write, with its dot, lower case.
  readonly extensions: readonly string[];
  /**
   * The extension a file's path (a recorded one, or one adopted) says its tab takes now under the link (a text
   * document's form may have changed since), or null when the path cannot tell.
   */
  extensionFromPath(path: string, link: LinkFile): string | null;
  /** Whether its file holds this tab of the document too, beside the native tab (a spreadsheet's every sheet tab). */
  holdsTab(tab: { kind?: string }): boolean;
  /**
   * The revision its files are recorded at, when it is not the native tab's (a spreadsheet's workbook rev). A
   * refusal throws `ApiError`, read as for any document.
   */
  revisionOf?(ctx: VerbContext, ref: NativeTabRef): Promise<number>;
  /** The extension the tab takes under the link, read from the api. */
  extensionOf(ctx: VerbContext, ref: NativeTabRef, link: LinkFile): Promise<string>;
  /**
   * The bytes for the extension, at the revision they were written from. A refusal throws `ApiError`, so the sync
   * reads it as for any document (trashed, unreadable, transient).
   */
  read(ctx: VerbContext, ref: NativeTabRef, extension: string): Promise<NativeBytes>;
  /**
   * Whether this adapter makes a document of the file: by its extension, then its bytes (null when they were not
   * read, as for a file too large to open).
   */
  adopts(file: { path: string; bytes: Uint8Array | null }): boolean;
  /**
   * A file's text by paragraph, in document order, for how alike two files are (native-files.md "Renames and moves");
   * null when it does not read.
   */
  textOf(bytes: Uint8Array, extension: string): Promise<string[] | null>;
  /** Makes the document from the file. A refusal under 500 answers its words; a refused credential and anything else throw. */
  adopt(ctx: VerbContext, input: AdoptInput): Promise<Adopted>;
  /**
   * Sends a changed file back whole: its model replaces the tab's (native-files.md "A text document"). A refused
   * credential and a failure past 500 throw.
   */
  sendWhole(ctx: VerbContext, ref: NativeTabRef, input: SendInput): Promise<Sent>;
  /**
   * Merges a file changed here and in LiveDoc by its text into the tab as it stands (native-files.md "A text
   * document", both moved). A refused credential and a failure past 500 throw. Absent for a kind changed whole (a
   * PDF): a file changed on both sides is then a conflict, settled by `--take`.
   */
  merge?(ctx: VerbContext, ref: NativeTabRef, input: MergeInput): Promise<Merged>;
};
