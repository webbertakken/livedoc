// Adopting a file (docs/specs/027-repositories/native-files.md "Adopting files"; the blueprint's Phase 2): its bytes
// re-read and matched to what the survey judged, the missing folders made (once a pass), the document made from the
// file by its adapter, then the file written as the document downloads, at the path the link's form gives it, with
// its record. A refusal under 500 is the api's words; a failure leaves the file as it is; a refused credential stops
// the pass.

import { posix } from 'node:path';
import { ApiError } from '@livedoc/api-client';
import type { Folder } from '@livedoc/api-schema';
import { failureOf } from '../../output/failure-of';
import type { LinkFile } from '../link-file';
import { SyncRecord } from '../sync-record';
import type { SyncAction } from '../sync-plan';
import type { NativeActing } from './native-acts';
import { nativePathOf, pathKey } from './native-paths';
import { NATIVE_ADAPTERS } from './registry';

type Adopt = Extract<SyncAction, { kind: 'adopt' }>;

export type Adopting = {
  native: NativeActing;
  link: LinkFile;
  // The folders made this pass, by their parent's id and name.
  made: Map<string, string>;
};

const notAdopted = (
  action: Adopt,
  why: 'refused' | 'failed' | 'changed',
  detail: string | null,
): SyncAction => ({
  kind: 'not-adopted',
  documentId: null,
  path: action.path,
  why,
  detail,
  count: 1,
});

// A failed request as this file's outcome: words under 500 (a token that may not add here), a failure otherwise; a
// refused credential stops the pass.
function outcomeOf(adopting: Adopting, action: Adopt, err: unknown): SyncAction {
  const { ctx, host } = adopting.native;
  const status = err instanceof ApiError ? err.status : null;
  if (status === 401) throw err;
  const failure = failureOf(err, host);
  ctx.log(`adopt-failed ${status ?? 'network'}`);
  return status !== null && status < 500
    ? notAdopted(action, 'refused', failure.message)
    : notAdopted(action, 'failed', failure.message);
}

// The folder the document goes in: the placement's, below each name of `create`, made once a pass.
async function folderOf(adopting: Adopting, action: Adopt): Promise<string> {
  const { ctx } = adopting.native;
  const { teamId } = action.placement;
  let parent = action.placement.folderId;
  for (const name of action.create) {
    const key = `${parent}/${name}`;
    let id = adopting.made.get(key);
    if (id === undefined) {
      id = ctx.newId();
      await ctx.api.json<{ folder: Folder }>('/folders', {
        method: 'POST',
        body: JSON.stringify({ id, name, parentId: parent, ...(teamId ? { teamId } : {}) }),
      });
      ctx.log(`folder-made ${id}`);
      adopting.made.set(key, id);
    }
    parent = id;
  }
  return parent;
}

const hashOfFile = async (adopting: Adopting, path: string) => {
  const bytes = await adopting.native.tree.readBytes(path);
  return { bytes, hash: bytes === null ? null : await SyncRecord.hashOf(bytes) };
};

export async function adoptAct(adopting: Adopting, action: Adopt): Promise<SyncAction> {
  const { native, link } = adopting;
  const { ctx, tree } = native;
  const adapter = NATIVE_ADAPTERS.find((a) => a.kind === action.adapter)!;
  const source = await hashOfFile(adopting, action.path);
  if (source.hash !== action.hash) {
    ctx.log('adopt-changed');
    return notAdopted(action, 'changed', null);
  }
  let documentId: string;
  let tabId: string;
  try {
    const folderId = await folderOf(adopting, action);
    const made = await adapter.adopt(ctx, {
      fileName: posix.basename(action.path),
      name: action.name,
      bytes: source.bytes!,
      placement: { teamId: action.placement.teamId, folderId },
    });
    if (!made.ok) {
      ctx.log(`adopt-refused ${action.adapter}`);
      return notAdopted(action, 'refused', made.message);
    }
    ({ documentId, tabId } = made);
    ctx.log(`adopted ${documentId} ${tabId}`);
  } catch (err) {
    return outcomeOf(adopting, action, err);
  }
  let written: { path: string; bytes: Uint8Array<ArrayBuffer>; rev: number };
  try {
    const ref = { documentId, tabId };
    const extension = await adapter.extensionOf(ctx, ref, link);
    const dirs = posix.dirname(action.to) === '.' ? [] : posix.dirname(action.to).split('/');
    const read = await adapter.read(ctx, ref, extension);
    written = { path: nativePathOf(dirs, action.name, extension), ...read };
  } catch (err) {
    return outcomeOf(adopting, action, err);
  }
  // A file changed since it was read keeps its change: the document is made, the file judged at the next pass.
  if ((await hashOfFile(adopting, action.path)).hash !== action.hash) {
    ctx.log(`changed-during-pass ${documentId}`);
    return {
      kind: 'refuse',
      documentId,
      path: action.path,
      reason: 'diverged',
      detail: null,
      native: true,
    };
  }
  const { path } = written;
  const caseOnly = path !== action.path && pathKey(path) === pathKey(action.path);
  if (caseOnly) await tree.rename(action.path, path);
  await tree.writeBytes(path, written.bytes);
  if (!caseOnly && path !== action.path) await tree.remove(action.path, false);
  const hash = await SyncRecord.hashOf(written.bytes);
  await native.records.write(null, {
    path,
    document: documentId,
    tab: tabId,
    rev: written.rev,
    hash,
  });
  ctx.log(`native-wrote ${documentId} ${tabId} rev ${written.rev} ${written.bytes.byteLength}`);
  native.remember(documentId, action.name, { [tabId]: written.rev });
  native.held.set(documentId, path);
  return { ...action, to: path };
}
