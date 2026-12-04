// Planning adoption (docs/specs/027-repositories/native-files.md "Adopting files"; the blueprint's Phase 2 table):
// each `local-new` file the survey left standing to one action, in path order: adopted into the folder its
// directories name below the covered folder (the missing ones named to make), or not adopted with why. The files no
// adapter adopts, or that no readable covered folder can take, are counted in one line each, last. Pure.

import { posix } from 'node:path';
import type { Folder } from '@livedoc/api-schema';
import type { Coverage } from '../coverage';
import type { LinkFile } from '../link-file';
import { folderHoldOf } from '../mirror-paths';
import type { SyncAction } from '../sync-plan';
import type { NativeAdapter } from './native-adapter';
import { nativePathOf, pathKey } from './native-paths';
import { nameProblemOf, nameProblemText } from './portable-name';

/**
 * A `local-new` file: what made it no document before any folder was asked, the adapter that adopts it, and the hash
 * of its bytes when they were read (a move pairs it by them).
 */
export type AdoptCandidate = {
  path: string;
  ignored: 'link' | 'size' | 'lfs' | null;
  adapter: NativeAdapter | null;
  hash: string | null;
};

export type AdoptionInput = {
  link: LinkFile;
  candidates: readonly AdoptCandidate[];
  coveredFolderId: string | null;
  tree: Coverage['tree'];
  // The paths native documents take this pass, by `pathKey`.
  claimed: ReadonlyMap<string, string>;
  // Every file of the walk, by `pathKey`: an adopted file never moves onto one.
  present: ReadonlyMap<string, string>;
};

type Placed =
  { ok: true; folderId: string; create: string[] } | { ok: false; folder: string; fix: string };

// The folder a file's directories name: the deepest that exists, and the names to make below it.
export function placeOf(
  dirs: readonly string[],
  coveredId: string,
  folders: readonly Folder[],
): Placed {
  const chain: Folder[] = [];
  let parent = coveredId;
  for (const [i, dir] of dirs.entries()) {
    const children = folders.filter((f) => f.parentId === parent);
    const exact = children.find((f) => f.name === dir);
    if (exact) {
      chain.push(exact);
      parent = exact.id;
      continue;
    }
    const near = children.find((f) => pathKey(f.name) === pathKey(dir));
    if (near)
      return {
        ok: false,
        folder: dirs.slice(0, i + 1).join('/'),
        fix: `the folder “${near.name}” differs only in letter case or form; rename one`,
      };
    const create = dirs.slice(i);
    for (const [j, name] of create.entries()) {
      const problem = nameProblemOf(name);
      if (problem)
        return {
          ok: false,
          folder: dirs.slice(0, i + j + 1).join('/'),
          fix: nameProblemText(problem),
        };
    }
    return { ok: true, folderId: parent, create };
  }
  const hold = folderHoldOf(chain, folders);
  return hold
    ? { ok: false, folder: hold.folder, fix: hold.fix }
    : { ok: true, folderId: parent, create: [] };
}

const notAdopted = (
  path: string | null,
  why: Extract<SyncAction, { kind: 'not-adopted' }>['why'],
  detail: string | null = null,
  count = 1,
): SyncAction => ({ kind: 'not-adopted', documentId: null, path, why, detail, count });

export function planAdoption(input: AdoptionInput): SyncAction[] {
  const { link, coveredFolderId, tree } = input;
  const candidates = [...input.candidates].sort((a, b) => (a.path < b.path ? -1 : 1));
  const actions: SyncAction[] = [];
  const claimed = new Map(input.claimed);
  const heldDirs = new Set<string>();
  let pending = 0;
  let uncovered = 0;
  for (const c of candidates) {
    if (c.ignored) {
      actions.push(notAdopted(c.path, c.ignored));
      continue;
    }
    if (coveredFolderId === null || tree === null) {
      uncovered += 1;
      continue;
    }
    if (c.adapter === null) {
      pending += 1;
      continue;
    }
    const dirs = posix.dirname(c.path) === '.' ? [] : posix.dirname(c.path).split('/');
    const placed = placeOf(dirs, coveredFolderId, tree.folders);
    if (!placed.ok) {
      if (!heldDirs.has(placed.folder))
        actions.push(notAdopted(placed.folder, 'folder', placed.fix));
      heldDirs.add(placed.folder);
      continue;
    }
    const base = posix.basename(c.path);
    const name = base.slice(0, base.length - posix.extname(base).length);
    const problem = nameProblemOf(name);
    if (problem) {
      actions.push(notAdopted(c.path, 'name', nameProblemText(problem)));
      continue;
    }
    // The survey hands an adapter only a file whose extension it reads.
    const to = nativePathOf(dirs, name, c.adapter.extensionFromPath(c.path, link)!);
    const key = pathKey(to);
    const moves = key !== pathKey(c.path);
    const holder = claimed.get(key) ?? (moves ? input.present.get(key) : undefined);
    if (holder !== undefined) {
      actions.push(notAdopted(c.path, 'collides', holder));
      continue;
    }
    claimed.set(key, c.path);
    actions.push({
      kind: 'adopt',
      documentId: null,
      path: c.path,
      to,
      name,
      adapter: c.adapter.kind,
      placement: { teamId: tree.teamId, folderId: placed.folderId },
      create: placed.create,
      hash: c.hash!,
    });
  }
  if (pending > 0) actions.push(notAdopted(null, 'pending', null, pending));
  if (uncovered > 0) actions.push(notAdopted(null, 'uncovered', null, uncovered));
  return actions;
}
