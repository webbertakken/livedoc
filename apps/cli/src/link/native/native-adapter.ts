// The adapter contract (docs/specs/027-repositories/native-files.md; plans' blueprint "Interfaces and contracts"):
// the shared sync layer knows no kind; each kind that is written as a native file says, through its adapter, which
// tab kind it writes, its extensions, which extension a tab takes under a link, and how its bytes are read at the
// revision they were written from. Adopting a file (Phase 2) and folding one back (Phase 3) join this contract
// when they are built.

import type { VerbContext } from '@livedoc/agent-verbs';
import type { TabKind } from '@livedoc/document';
import type { LinkFile } from '../link-file';

/** A native tab, addressed. */
export type NativeTabRef = { documentId: string; tabId: string };

/** A native file's bytes and the revision of the tab they hold. */
export type NativeBytes = { bytes: Uint8Array<ArrayBuffer>; rev: number };

export type NativeAdapter = {
  // What the adapter writes, by name, in logs.
  readonly kind: string;
  // The tab kind whose native tab makes a document this adapter's.
  readonly tabKind: TabKind;
  // Every extension it may write, with its dot, lower case.
  readonly extensions: readonly string[];
  /**
   * The extension a recorded file's path says this tab takes now under the link (a text document's form may have
   * changed since), or null when the path cannot tell.
   */
  extensionFromPath(path: string, link: LinkFile): string | null;
  /** The extension the tab takes under the link, read from the api. */
  extensionOf(ctx: VerbContext, ref: NativeTabRef, link: LinkFile): Promise<string>;
  /**
   * The bytes for the extension, at the revision they were written from. A refusal throws `ApiError`, so the sync
   * reads it as for any document (trashed, unreadable, transient).
   */
  read(ctx: VerbContext, ref: NativeTabRef, extension: string): Promise<NativeBytes>;
};
