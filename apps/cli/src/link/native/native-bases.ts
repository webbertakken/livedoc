// The bases a text document file merges from (docs/specs/027-repositories/native-files.md "A text document", The
// base): the bytes a record names, by their hash, found among those the CLI keeps in its local sync state (each file
// the sync writes, and each file found matching its record), then in git as committed and as staged. The newest
// SYNC_BASES_KEPT per tab are kept, each named `<when>-<hash>`; directories 0700, files 0600, as the rest of the local
// sync state.

import { posix } from 'node:path';
import type { CliIo } from '../../io';
import { SYNC_BASES_KEPT } from '../constants';
import { SyncRecord } from '../sync-record';
import type { NativeTabRef } from './native-adapter';

const DIR_MODE = 0o700;
const FILE_MODE = 0o600;

/** Where a base was found, for the log. */
export type BaseSource = 'kept' | 'committed' | 'staged';

/** What a record names of its file: where it is, and the hash of the bytes it was written as. */
export type BaseRecord = { document: string; tab: string; path: string; hash: string };

export type NativeBases = {
  /** Keeps the bytes as a base of the tab, unless bytes of that hash are kept already (read only when they are not). */
  keep(ref: NativeTabRef, hash: string, bytes: () => Promise<Uint8Array | null>): Promise<void>;
  /** The bytes the record names, and where they were found; null when none is reachable. */
  find(record: BaseRecord): Promise<{ bytes: Uint8Array; source: BaseSource } | null>;
};

const hexOf = (hash: string) => hash.slice('sha256:'.length);

/** The bases of the link whose local sync state is at `stateDir`, its files under `dir`. */
export function nativeBases(io: CliIo, stateDir: string, dir: string): NativeBases {
  const dirOf = (documentId: string, tabId: string) =>
    posix.join(stateDir, 'bases', `${documentId}.${tabId}`);

  const namesIn = async (at: string) => ((await io.files.list(at)) ?? []).map((e) => e.name);

  // `git show <spec>` in the link's dir: the file as git holds it, taken only when its hash is the record's.
  async function fromGit(spec: string, hash: string): Promise<Uint8Array | null> {
    const run = await io.runTool('git', ['-C', dir, 'show', spec], '');
    if (run?.code !== 0 || !run.bytes) return null;
    return (await SyncRecord.hashOf(run.bytes)) === hash ? run.bytes : null;
  }

  return {
    async keep({ documentId, tabId }, hash, bytes) {
      const at = dirOf(documentId, tabId);
      const names = await namesIn(at);
      if (names.some((n) => n.endsWith(`-${hexOf(hash)}`))) return;
      const held = await bytes();
      if (held === null) return;
      await io.files.mkdir(at, DIR_MODE);
      const file = posix.join(at, `${io.now()}-${hexOf(hash)}`);
      await io.files.writeBytes(file, held);
      await io.files.chmod(file, FILE_MODE);
      const kept = (await namesIn(at)).sort();
      for (const name of kept.slice(0, Math.max(0, kept.length - SYNC_BASES_KEPT)))
        await io.files.remove(posix.join(at, name));
    },

    async find(record) {
      const at = dirOf(record.document, record.tab);
      const name = (await namesIn(at)).find((n) => n.endsWith(`-${hexOf(record.hash)}`));
      const kept = name ? await io.files.readBytes(posix.join(at, name)) : null;
      if (kept && (await SyncRecord.hashOf(kept)) === record.hash)
        return { bytes: kept, source: 'kept' };
      const committed = await fromGit(`HEAD:./${record.path}`, record.hash);
      if (committed) return { bytes: committed, source: 'committed' };
      const staged = await fromGit(`:./${record.path}`, record.hash);
      return staged ? { bytes: staged, source: 'staged' } : null;
    },
  };
}
