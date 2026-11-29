// Acting on a native plan (docs/specs/027-repositories/native-files.md; the blueprint's "Behaviour and state"):
// a native file written from its adapter and its record after it, a record rebuilt from a file that matches, a file
// and its record removed. A file edited while the pass ran is never written over or removed: it is refused as
// changed here, its edit kept.

import type { VerbContext } from '@livedoc/agent-verbs';
import { transientOfRead } from '../read-failure';
import type { MirrorTree } from '../mirror-tree';
import { SyncRecord } from '../sync-record';
import type { RecordTree } from '../sync-records';
import type { SyncAction } from '../sync-plan';
import { pathKey } from './native-paths';
import { NATIVE_ADAPTERS } from './registry';

export type NativeActing = {
  ctx: VerbContext;
  host: string;
  tree: MirrorTree;
  records: RecordTree;
  // Each judged file's hash at survey time, by path relative to the link's dir.
  hashes: ReadonlyMap<string, string | null>;
  // Records the document's tab revision in the local sync state.
  remember: (documentId: string, name: string, revs: Record<string, number>) => void;
  forget: (documentId: string) => void;
  // Each native document's file after the pass, by document id.
  held: Map<string, string>;
};

type Action<K extends SyncAction['kind']> = Extract<SyncAction, { kind: K }>;

// Whether the file still holds what the survey hashed (absent then: absent now).
async function unchanged(acting: NativeActing, path: string): Promise<boolean> {
  const bytes = await acting.tree.readBytes(path);
  const now = bytes === null ? null : await SyncRecord.hashOf(bytes);
  return now === (acting.hashes.get(path) ?? null);
}

const changedHere = (
  acting: NativeActing,
  documentId: string,
  path: string,
  reason: 'diverged' | 'gone-changed' | 'lowered-changed',
  detail: string | null = null,
): SyncAction => {
  acting.ctx.log(`changed-during-pass ${documentId}`);
  return { kind: 'refuse', documentId, path, reason, detail, native: true };
};

// The adapter's bytes, or the read's failure as the document's transient action; a refused credential stops the pass.
async function readBytes(acting: NativeActing, action: Action<'native-write' | 'native-rebuild'>) {
  const adapter = NATIVE_ADAPTERS.find((a) => a.kind === action.adapter)!;
  try {
    return await adapter.read(
      acting.ctx,
      { documentId: action.documentId, tabId: action.tabId },
      action.extension,
    );
  } catch (err) {
    return transientOfRead(acting.ctx, acting.host, action, err);
  }
}

async function recordWritten(
  acting: NativeActing,
  action: Action<'native-write' | 'native-rebuild'>,
  rev: number,
  hash: string,
) {
  const { documentId, tabId, path, name } = action;
  await acting.records.write(null, { path, document: documentId, tab: tabId, rev, hash });
  acting.ctx.log(`record-written ${documentId}`);
  acting.remember(documentId, name, { [tabId]: rev });
  acting.held.set(documentId, path);
}

export async function nativeWriteAct(
  acting: NativeActing,
  action: Action<'native-write'>,
): Promise<SyncAction> {
  const read = await readBytes(acting, action);
  if ('kind' in read) return read;
  const { path, from, documentId } = action;
  if (!(await unchanged(acting, path))) return changedHere(acting, documentId, path, 'diverged');
  if (from !== null && !(await unchanged(acting, from)))
    return changedHere(acting, documentId, from, 'diverged');
  // A move that changes only letter case renames the file itself, so a case-insensitive disk sees it.
  if (from !== null && pathKey(from) === pathKey(path)) await acting.tree.rename(from, path);
  await acting.tree.writeBytes(path, read.bytes);
  if (from !== null && pathKey(from) !== pathKey(path)) await acting.tree.remove(from, false);
  acting.ctx.log(
    `native-wrote ${documentId} ${action.tabId} rev ${read.rev} ${read.bytes.byteLength}`,
  );
  await recordWritten(acting, action, read.rev, await SyncRecord.hashOf(read.bytes));
  return { ...action, rev: { from: action.rev.from, to: read.rev } };
}

export async function nativeRebuildAct(
  acting: NativeActing,
  action: Action<'native-rebuild'>,
): Promise<SyncAction> {
  const read = await readBytes(acting, action);
  if ('kind' in read) return read;
  const hash = await SyncRecord.hashOf(read.bytes);
  if (hash !== acting.hashes.get(action.path)) {
    // Not LiveDoc's bytes now, and no record to tell an edit from an older snapshot: kept until folding back is built.
    acting.ctx.log(`record-rebuild-refused ${action.documentId}`);
    return changedHere(acting, action.documentId, action.path, 'diverged');
  }
  acting.ctx.log(`record-rebuilt ${action.documentId}`);
  await recordWritten(acting, action, read.rev, hash);
  return {
    kind: 'native-none',
    documentId: action.documentId,
    name: action.name,
    path: action.path,
    tabId: action.tabId,
    rev: read.rev,
  };
}

export async function nativeRemoveAct(
  acting: NativeActing,
  action: Action<'native-remove'>,
  level: string,
): Promise<SyncAction> {
  const { path, documentId, reason } = action;
  if (path !== null) {
    if (!(await unchanged(acting, path)))
      return reason === 'lowered'
        ? changedHere(acting, documentId, path, 'lowered-changed', level)
        : changedHere(acting, documentId, path, 'gone-changed');
    await acting.tree.remove(path, false);
  }
  await acting.records.remove(null, documentId);
  acting.ctx.log(`native-removed ${documentId} ${reason}`);
  if (reason !== 'lowered') acting.forget(documentId);
  return action;
}
