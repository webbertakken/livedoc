// Acting on a native plan (docs/specs/027-repositories/native-files.md; the blueprint's "Behaviour and state"):
// a native file written from its adapter and its record after it, a record rebuilt from a file that matches, a file
// and its record removed. A file edited while the pass ran is never written over or removed: it is refused as
// changed here, its edit kept.

import { posix } from 'node:path';
import type { VerbContext } from '@livedoc/agent-verbs';
import { transientOfRead } from '../read-failure';
import type { MirrorTree } from '../mirror-tree';
import { SyncRecord } from '../sync-record';
import type { RecordTree } from '../sync-records';
import type { SyncAction } from '../sync-plan';
import { pathKey } from './native-paths';
import { NATIVE_ADAPTERS } from './registry';
import type { NativeBases } from './native-bases';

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
  // The bases a changed file merges from (native-files.md "A text document", The base).
  bases: NativeBases;
};

type Action<K extends SyncAction['kind']> = Extract<SyncAction, { kind: K }>;

// Whether the file still holds what the survey hashed (absent then: absent now).
export async function unchanged(acting: NativeActing, path: string): Promise<boolean> {
  const bytes = await acting.tree.readBytes(path);
  const now = bytes === null ? null : await SyncRecord.hashOf(bytes);
  return now === (acting.hashes.get(path) ?? null);
}

export const changedHere = (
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
export async function readBytes(
  acting: NativeActing,
  action: Action<
    'native-write' | 'native-rebuild' | 'native-send' | 'native-merge' | 'native-move'
  >,
) {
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

// The record of the bytes the file holds now, and those bytes kept as its next base.
export async function recordWritten(
  acting: NativeActing,
  action: Action<
    'native-write' | 'native-rebuild' | 'native-send' | 'native-merge' | 'native-move'
  >,
  rev: number,
  bytes: Uint8Array<ArrayBuffer>,
) {
  const { documentId, tabId, path, name } = action;
  const hash = await SyncRecord.hashOf(bytes);
  await acting.bases.keep({ documentId, tabId }, hash, async () => bytes);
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
  await writeOver(acting, from ?? path, path, read.bytes);
  acting.ctx.log(
    `native-wrote ${documentId} ${action.tabId} rev ${read.rev} ${read.bytes.byteLength}`,
  );
  await recordWritten(acting, action, read.rev, read.bytes);
  const lacks = read.lacks ? { lacks: read.lacks } : {};
  return { ...action, rev: { from: action.rev.from, to: read.rev }, ...lacks };
}

export async function nativeRebuildAct(
  acting: NativeActing,
  action: Action<'native-rebuild'>,
  dir: string,
): Promise<SyncAction> {
  const read = await readBytes(acting, action);
  if ('kind' in read) return read;
  const hash = await SyncRecord.hashOf(read.bytes);
  if (hash !== acting.hashes.get(action.path)) {
    const { documentId, name, path, tabId, extension, adapter } = action;
    // A kind changed whole merges nothing: a file that differs, with no record, is a conflict until a side is taken.
    if (!NATIVE_ADAPTERS.find((a) => a.kind === adapter)!.merge) {
      acting.ctx.log(`file-conflict ${documentId}`);
      return { kind: 'refuse', documentId, path, reason: 'conflict', detail: null, native: true };
    }
    // Not LiveDoc's bytes now, and no record to tell an edit from an older snapshot: merged without a base.
    acting.ctx.log(`record-rebuild-baseless ${documentId}`);
    const merge = { documentId, name, path, from: path, tabId, extension, adapter };
    const rev = { from: read.rev, to: read.rev };
    return nativeMergeAct(acting, { kind: 'native-merge', ...merge, hash: null, rev }, dir);
  }
  acting.ctx.log(`record-rebuilt ${action.documentId}`);
  await recordWritten(acting, action, read.rev, read.bytes);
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

// Writes the tab's bytes at `path`, the file at `from` renamed (a letter-case move, so a case-insensitive disk sees
// it) or removed when the path moved.
export async function writeOver(
  acting: NativeActing,
  from: string,
  path: string,
  bytes: Uint8Array<ArrayBuffer>,
) {
  if (from !== path && pathKey(from) === pathKey(path)) await acting.tree.rename(from, path);
  await acting.tree.writeBytes(path, bytes);
  if (from !== path && pathKey(from) !== pathKey(path)) await acting.tree.remove(from, false);
}

export async function nativeSendAct(
  acting: NativeActing,
  action: Action<'native-send'>,
  dir: string,
): Promise<SyncAction> {
  const { from, path, documentId, tabId } = action;
  // The file sent is the one the plan judged; a file at its new path that livedoc did not write is never written over.
  if (!(await unchanged(acting, from))) return changedHere(acting, documentId, from, 'diverged');
  if (from !== path && pathKey(from) !== pathKey(path) && !(await unchanged(acting, path)))
    return changedHere(acting, documentId, path, 'diverged');
  const bytes = (await acting.tree.readBytes(from))!;
  const adapter = NATIVE_ADAPTERS.find((a) => a.kind === action.adapter)!;
  let sent;
  try {
    sent = await adapter.sendWhole(
      acting.ctx,
      { documentId, tabId },
      {
        bytes,
        baseRev: action.baseRev,
        path: posix.join(dir, from),
        take: action.reason === 'take',
        summary: `From ${posix.join(dir, from)}`,
      },
    );
  } catch (err) {
    return transientOfRead(acting.ctx, acting.host, action, err);
  }
  if (!sent.ok) {
    if (sent.stale) {
      acting.ctx.log(`native-send-stale ${documentId}`);
      return {
        kind: 'refuse',
        documentId,
        path: from,
        reason: 'diverged',
        detail: null,
        native: true,
      };
    }
    acting.ctx.log(`native-send-refused ${documentId} ${sent.status}`);
    // Refused for who sent it (403) or for what LiveDoc holds (409): not sent; otherwise the file does not read.
    const reason = sent.status === 403 || sent.status === 409 ? 'not-sent' : 'unreadable-file';
    return { kind: 'refuse', documentId, path: from, reason, detail: sent.message, native: true };
  }
  const read = await readBytes(acting, action);
  if ('kind' in read) return read;
  // Saved again while the file was sent: that edit is kept, and judged at the next pass.
  if (!(await unchanged(acting, from))) return changedHere(acting, documentId, from, 'diverged');
  await writeOver(acting, from, path, read.bytes);
  acting.ctx.log(`native-sent ${documentId} ${tabId} rev ${action.rev.from}→${read.rev}`);
  await recordWritten(acting, action, read.rev, read.bytes);
  return {
    ...action,
    rev: { from: action.rev.from, to: read.rev },
    threads: {
      resolved: sent.threadsResolved,
      removed: sent.threadsRemoved,
      repliesRemoved: sent.repliesRemoved,
      conflicts: sent.conflicts,
    },
  };
}

// A file changed here and in LiveDoc, merged by its text into the tab as it stands (native-files.md "A text document",
// both moved), from the nearest base found. With nothing left unapplied the tab's bytes are written over the file and
// its record moves on; otherwise the file is kept as it is, its record unmoved, and what was not applied is reported.
export async function nativeMergeAct(
  acting: NativeActing,
  action: Action<'native-merge'>,
  dir: string,
): Promise<SyncAction> {
  const { from, path, documentId, tabId } = action;
  if (!(await unchanged(acting, from))) return changedHere(acting, documentId, from, 'diverged');
  if (from !== path && pathKey(from) !== pathKey(path) && !(await unchanged(acting, path)))
    return changedHere(acting, documentId, path, 'diverged');
  const bytes = (await acting.tree.readBytes(from))!;
  const { hash } = action;
  const base =
    hash === null
      ? null
      : await acting.bases.find({ document: documentId, tab: tabId, path: from, hash });
  acting.ctx.log(`base ${base ? base.source : 'none'} ${documentId}`);
  const adapter = NATIVE_ADAPTERS.find((a) => a.kind === action.adapter)!;
  const named = posix.join(dir, from);
  let merged;
  try {
    // The plan merges only a kind that merges (native-plan.ts).
    merged = await adapter.merge!(
      acting.ctx,
      { documentId, tabId },
      { bytes, base: base?.bytes ?? null, path: named, summary: `From ${named}` },
    );
  } catch (err) {
    return transientOfRead(acting.ctx, acting.host, action, err);
  }
  if (!merged.ok) {
    acting.ctx.log(`native-merge-refused ${documentId} ${merged.status}`);
    // LiveDoc kept moving through every attempt: kept, and merged again at the next sync.
    if (merged.status === 412)
      return {
        kind: 'refuse',
        documentId,
        path: from,
        reason: 'diverged',
        detail: null,
        native: true,
      };
    const reason = merged.status === 403 ? 'not-sent' : 'unreadable-file';
    return { kind: 'refuse', documentId, path: from, reason, detail: merged.message, native: true };
  }
  const { conflicts, unapplied, baseless, threadsResolved, repliesRemoved } = merged;
  acting.ctx.log(
    `native-merged ${documentId} ${tabId} conflicts=${conflicts.length} unapplied=${unapplied.length}`,
  );
  const result = {
    conflicts,
    unapplied,
    baseless,
    threadsResolved,
    repliesRemoved,
    written: false,
  };
  if (unapplied.length > 0) return { ...action, merged: result };
  const read = await readBytes(acting, action);
  if ('kind' in read) return read;
  // Saved again while the merge ran: that edit is kept, and merged at the next pass.
  if (!(await unchanged(acting, from))) return changedHere(acting, documentId, from, 'diverged');
  await writeOver(acting, from, path, read.bytes);
  await recordWritten(acting, action, read.rev, read.bytes);
  return {
    ...action,
    rev: { from: action.rev.from, to: read.rev },
    merged: { ...result, written: true },
  };
}
