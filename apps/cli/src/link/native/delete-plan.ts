// Planning deletes made in the repository (docs/specs/027-repositories/native-files.md "Deletes"; the blueprint's
// Phase 4b table): each native document whose recorded file is missing, no move explaining it, goes to the Trash,
// or is written again when LiveDoc changed it since (an edit outranks a delete), or waits where a delete does not
// act. A folder its documents all left goes with them, deepest first, once nothing is left in it. With no file the
// link wrote left at all, the directory is gone whole: the pass halts. Pure.

import type { Folder } from '@livedoc/api-schema';
import type { Coverage } from '../coverage';
import type { SyncAction } from '../sync-plan';
import type { DeleteGate } from './delete-gate';
import type { MissingFile } from './move-plan';
import { nativePathOf, pathKey } from './native-paths';

export type DeleteInput = {
  missing: readonly MissingFile[];
  gate: DeleteGate;
  // Whether any file is left under the link's directory but the ones it generates: a recorded native file, a tracked
  // mirror file, or any other file of the walk.
  anyLeft: boolean;
  // Every covered document, by its folders' names below the covered folder.
  covered: readonly { id: string; folderPath: readonly string[] }[];
  coveredFolderId: string | null;
  tree: Coverage['tree'];
  // Every file of the walk, by `pathKey`.
  present: ReadonlyMap<string, string>;
};

export type DeletePlan = { actions: SyncAction[]; halted: boolean };

type FolderRemove = Extract<SyncAction, { kind: 'folder-remove' }>;

const startsWith = (path: readonly string[], chain: readonly string[]) =>
  chain.every((name, i) => path[i] === name);

// The folders of the covered folder's tree by their chain of names below it.
function foldersByChain(coveredId: string, folders: readonly Folder[]) {
  const byChain = new Map<string, Folder>();
  const walk = (parent: string, chain: string[]) => {
    for (const f of folders.filter((x) => x.parentId === parent)) {
      const next = [...chain, f.name];
      byChain.set(next.join('/'), f);
      walk(f.id, next);
    }
  };
  walk(coveredId, []);
  return byChain;
}

// The folders the trashed documents leave empty, deepest first.
function emptiedFolders(input: DeleteInput, trashed: readonly MissingFile[]): FolderRemove[] {
  if (input.coveredFolderId === null || input.tree === null) return [];
  const byChain = foldersByChain(input.coveredFolderId, input.tree.folders);
  const gone = new Set(trashed.map((m) => m.doc.documentId));
  const chains = [
    ...new Set(
      trashed.flatMap((m) =>
        m.doc.folderPath.map((_, i) => m.doc.folderPath.slice(0, i + 1).join('/')),
      ),
    ),
  ]
    // By name in code units, then (a stable sort) deepest first.
    .sort()
    .sort((a, b) => b.split('/').length - a.split('/').length);
  const removed = new Set<string>();
  const out: FolderRemove[] = [];
  for (const key of chains) {
    const folder = byChain.get(key);
    if (!folder) continue;
    const chain = key.split('/');
    const docLeft = input.covered.some((d) => !gone.has(d.id) && startsWith(d.folderPath, chain));
    const folderLeft = input.tree.folders.some(
      (f) => f.parentId === folder.id && !removed.has(f.id),
    );
    const prefix = `${pathKey(key)}/`;
    const fileLeft = [...input.present.keys()].some((p) => p.startsWith(prefix));
    if (docLeft || folderLeft || fileLeft) continue;
    removed.add(folder.id);
    out.push({
      kind: 'folder-remove',
      documentId: null,
      folderId: folder.id,
      name: folder.name,
      path: key,
      documents: trashed
        .filter((m) => startsWith(m.doc.folderPath, chain))
        .map((m) => m.doc.documentId),
    });
  }
  return out;
}

export function planDeletes(input: DeleteInput): DeletePlan {
  if (input.missing.length === 0) return { actions: [], halted: false };
  if (!input.anyLeft)
    return {
      actions: [{ kind: 'report', reason: 'halted', documentId: null, path: null }],
      halted: true,
    };
  const actions: SyncAction[] = [];
  const trashed: MissingFile[] = [];
  for (const m of input.missing) {
    const { doc, record, rev } = m;
    const { documentId, name } = doc;
    if (rev !== record.rev) {
      const path = nativePathOf(doc.folderPath, name, doc.extension!);
      const there = input.present.get(pathKey(path));
      actions.push(
        there !== undefined
          ? { kind: 'refuse', documentId, path, reason: 'occupied', detail: there, native: true }
          : {
              kind: 'native-write',
              documentId,
              name,
              tabId: doc.tabId,
              extension: doc.extension!,
              adapter: doc.adapter.kind,
              reason: 'restored',
              path,
              from: null,
              rev: { from: record.rev, to: rev },
            },
      );
      continue;
    }
    if (!input.gate.acts) {
      actions.push({
        kind: 'report',
        reason: 'deleted',
        documentId,
        path: record.path,
        gate: input.gate,
      });
      continue;
    }
    trashed.push(m);
    actions.push({ kind: 'native-trash', documentId, name, path: record.path });
  }
  return { actions: [...actions, ...emptiedFolders(input, trashed)], halted: false };
}
