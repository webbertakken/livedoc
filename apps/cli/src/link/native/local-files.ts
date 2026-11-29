// The files of a link's directory (docs/specs/027-repositories/native-files.md "Adopting files"): every file under
// `dir`, walked as the scan walks it (dot names and `node_modules` never entered, a directory holding its own link
// file left to that link), symbolic links listed and never followed; and the files a link generates, which are never
// documents. Paths are relative to the mirror directory, POSIX separators.

import { posix } from 'node:path';
import type { CliIo } from '../../io';
import { PULL_FILE_SUFFIX } from '../../sync/pull-file';
import { INDEX_FILE_NAME, LINK_FILE_NAME } from '../constants';
import { byName, isWalked } from '../find-links';
import type { LinkFile } from '../link-file';

export type LocalFile = { path: string; kind: 'file' | 'link' };

// The suffixes only a link writes: mirror files, outline files named after them, renders.
const GENERATED_SUFFIXES = [PULL_FILE_SUFFIX, '.livedoc.md', '.livedoc.svg'];

export async function walkLocalFiles(io: CliIo, link: LinkFile): Promise<LocalFile[]> {
  const base = posix.join(link.root, link.mirror.dir);
  const found: LocalFile[] = [];
  const walk = async (dir: string, nested: boolean): Promise<void> => {
    const entries = [...((await io.files.list(dir)) ?? [])].sort(byName);
    if (nested && entries.some((e) => e.kind === 'file' && e.name === LINK_FILE_NAME)) return;
    for (const entry of entries) {
      if (!isWalked(entry.name)) continue;
      const path = posix.join(dir, entry.name);
      if (entry.kind === 'dir') await walk(path, true);
      else found.push({ path: posix.relative(base, path), kind: entry.kind });
    }
  };
  await walk(base, false);
  return found.sort((a, b) => (a.path < b.path ? -1 : 1));
}

/** Whether a link wrote the file: `outlines` holds the outline paths of this pass's mirror files. */
export function isGeneratedPath(path: string, outlines: ReadonlySet<string>): boolean {
  const name = posix.basename(path);
  return (
    GENERATED_SUFFIXES.some((s) => name.endsWith(s)) ||
    outlines.has(path) ||
    path === INDEX_FILE_NAME ||
    name === LINK_FILE_NAME
  );
}
