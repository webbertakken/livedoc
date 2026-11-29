// Where a document's files go (docs/specs/027-repositories/repository-link.md): under the mirror
// directory, by the folders between the covered folder and the document's (RL7), then the document's slug; a slug
// another document's file holds takes the short id, then the whole id (CLI27, CLI85). Paths are relative to the
// mirror directory, with POSIX separators.

import { posix } from 'node:path';
import { fileSlug, idSlug, nameSafeId, PULL_FILE_SUFFIX } from '../sync/pull-file';
import { pathKey } from './native/native-paths';
import { nameProblemOf, nameProblemText } from './native/portable-name';

export type FolderNode = { id: string; name: string; parentId: string | null };

// The folders from the covered folder (exclusive) down to `folderId` (inclusive), top first; empty in the covered
// folder itself, or when `folderId` is not below it.
export function folderChain(
  folderId: string | null,
  coveredFolderId: string | null,
  folders: ReadonlyMap<string, FolderNode>,
): FolderNode[] {
  const chain: FolderNode[] = [];
  for (let at = folderId === null ? undefined : folders.get(folderId); at;) {
    if (at.id === coveredFolderId) return chain.reverse();
    chain.push(at);
    at = at.parentId === null ? undefined : folders.get(at.parentId);
  }
  return [];
}

// The directories a document's files go in: its folders' own names (RL7; native-files.md "Names and paths").
export const folderPathSegments = (
  folderId: string | null,
  coveredFolderId: string | null,
  folders: ReadonlyMap<string, FolderNode>,
): string[] => folderChain(folderId, coveredFolderId, folders).map((f) => f.name);

// The directories as they were once named, slugged, so a mirror file there moves to its folder's name once.
export const legacyFolderPath = (chain: readonly FolderNode[]): string[] =>
  chain.map((f) => fileSlug(f.name, f.id));

// Why a document's folders cannot all be directories: the first on its path whose name is no file name, or that
// collides with a sibling the first by name (then id) in code units keeps.
export type FolderHold = { folder: string; fix: string };

const before = (a: FolderNode, b: FolderNode) =>
  a.name < b.name || (a.name === b.name && a.id < b.id);

export function folderHoldOf(
  chain: readonly FolderNode[],
  folders: Iterable<FolderNode>,
): FolderHold | null {
  const all = [...folders];
  for (const [i, f] of chain.entries()) {
    const folder = chain
      .slice(0, i + 1)
      .map((c) => c.name)
      .join('/');
    const problem = nameProblemOf(f.name);
    if (problem) return { folder, fix: nameProblemText(problem) };
    const keeper = all.find(
      (o) =>
        o.id !== f.id &&
        o.parentId === f.parentId &&
        pathKey(o.name) === pathKey(f.name) &&
        before(o, f),
    );
    if (keeper) return { folder, fix: `${keeper.name} holds that directory; rename one` };
  }
  return null;
}

// The paths a document's mirror file may take, in order: its slug, then its short id, then its whole id.
export function mirrorPathCandidates(
  document: { id: string; name: string },
  folderPath: readonly string[],
): string[] {
  const slug = fileSlug(document.name, document.id);
  const candidates = [slug, `${slug}-${idSlug(document.id)}`, `${slug}-${nameSafeId(document.id)}`];
  return candidates.map((name) => posix.join(...folderPath, `${name}${PULL_FILE_SUFFIX}`));
}

export function mirrorPathFor(
  document: { id: string; name: string },
  folderPath: readonly string[],
  taken: ReadonlySet<string>,
): string {
  const paths = mirrorPathCandidates(document, folderPath);
  return paths.find((path) => !taken.has(path)) ?? paths.at(-1)!;
}

export function outlinePathOf(mirrorPath: string): string {
  return `${mirrorPath.slice(0, -PULL_FILE_SUFFIX.length)}.md`;
}
