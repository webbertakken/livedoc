// Acting on a move made in the repository (docs/specs/027-repositories/native-files.md "Renames and moves"; the
// blueprint's Phase 4a): the document renamed and refiled (its missing folders made once a pass, as adopting makes
// them), then the record following the file as the survey read it; a file changed as it moved is then sent or merged
// as any changed file is (Phase 4c). Otherwise the tab's bytes are written first when LiveDoc moved on or the link's
// form moves the file, unless the file was saved again meanwhile. A refusal under 500 is the
// api's words and changes nothing; a refused credential stops the pass.

import { ApiError } from '@livedoc/api-client';
import { failureOf } from '../../output/failure-of';
import { transientOfRead } from '../read-failure';
import type { SyncAction } from '../sync-plan';
import type { Adopting } from './adopt-acts';
import { folderFor } from './folders-made';
import { SyncRecord } from '../sync-record';
import {
  changedHere,
  nativeMergeAct,
  nativeSendAct,
  readBytes,
  recordWritten,
  writeOver,
} from './native-acts';

type Move = Extract<SyncAction, { kind: 'native-move' }>;

// Whether the file still holds the bytes the move was judged by (the adoption survey hashed it, not the native one).
async function still(adopting: Adopting, action: Move): Promise<boolean> {
  const bytes = await adopting.native.tree.readBytes(action.from);
  return bytes !== null && (await SyncRecord.hashOf(bytes)) === action.hash;
}

const documentPath = (id: string) => `/documents/${encodeURIComponent(id)}`;

// The rename and the refile the move asks of LiveDoc.
async function placeInLiveDoc(adopting: Adopting, action: Move) {
  const { ctx } = adopting.native;
  const { documentId, rename, refile } = action;
  if (rename !== null)
    await ctx.api.json(documentPath(documentId), {
      method: 'PUT',
      body: JSON.stringify({ name: rename }),
    });
  if (refile !== null) {
    const folderId = await folderFor(ctx, adopting.made, refile.placement, refile.create);
    // The api answers a refile with no body (204).
    const res = await ctx.api.fetch(`${documentPath(documentId)}/folder`, {
      method: 'PUT',
      body: JSON.stringify({ folderId, teamId: refile.placement.teamId }),
    });
    if (!res.ok) throw new ApiError(res.status, await res.text());
  }
}

// A file changed as it moved, folded back as a changed file is (native-files.md "A text document"): sent whole when
// only the file moved since its record, merged when LiveDoc moved too.
function foldBack(adopting: Adopting, action: Move): Promise<SyncAction> {
  const { native, link } = adopting;
  const { documentId, name, path, from, tabId, extension, adapter, rev } = action;
  const doc = { documentId, name, path, from, tabId, extension, adapter };
  return rev.from === rev.to
    ? nativeSendAct(
        native,
        { kind: 'native-send', ...doc, reason: 'ahead', baseRev: rev.from, rev },
        link.mirror.dir,
      )
    : nativeMergeAct(
        native,
        { kind: 'native-merge', ...doc, hash: action.recordHash, rev },
        link.mirror.dir,
      );
}

export async function moveAct(adopting: Adopting, action: Move): Promise<SyncAction> {
  const { native } = adopting;
  const { ctx, host } = native;
  const { documentId, from, path } = action;
  const edited = action.hash !== action.recordHash;
  try {
    await placeInLiveDoc(adopting, action);
  } catch (err) {
    const status = err instanceof ApiError ? err.status : null;
    if (status === null || status === 401 || status >= 500)
      return transientOfRead(ctx, host, action, err);
    ctx.log(`move-refused ${documentId} ${status}`);
    const detail = failureOf(err, host).message;
    return { kind: 'refuse', documentId, path: from, reason: 'not-sent', detail, native: true };
  }
  ctx.log(
    `moved ${documentId} rename=${action.rename === null ? 0 : 1} refile=${action.refile === null ? 0 : 1} kept=${action.kept ? 1 : 0} edited=${edited ? 1 : 0}`,
  );
  // The record follows the file at once, holding the bytes it named: a file changed as it moved, or saved again
  // meanwhile, is then judged as changed here, never as a delete and a new document.
  const recordMove = async () => {
    const { tabId, recordHash: hash, rev } = action;
    await native.records.write(null, {
      path: from,
      document: documentId,
      tab: tabId,
      rev: rev.from,
      hash,
    });
    native.remember(documentId, action.name, { [tabId]: rev.from });
    native.held.set(documentId, from);
  };
  if (edited) {
    await recordMove();
    return { ...action, then: await foldBack(adopting, action) };
  }
  if (action.rev.from === action.rev.to && path === from) {
    await recordMove();
    return action;
  }
  const read = await readBytes(native, action);
  if ('kind' in read) {
    await recordMove();
    return read;
  }
  // Saved again while LiveDoc moved it: that edit is kept, and judged at the next pass.
  if (!(await still(adopting, action))) {
    await recordMove();
    return changedHere(native, documentId, from, 'diverged');
  }
  await writeOver(native, from, path, read.bytes);
  await recordWritten(native, action, read.rev, read.bytes);
  return { ...action, rev: { from: action.rev.from, to: read.rev } };
}
