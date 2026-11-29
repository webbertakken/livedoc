// The files a pass may adopt (docs/specs/027-repositories/native-files.md "Adopting files"): the walk, less the
// files a link generates, those at a native document's or a record's path, and those ignored in silence (`[mirror]
// ignore`, git's ignores); each left standing judged by what it is (a symbolic link, too large, an LFS pointer) and
// by the adapter that adopts it. Reads the bytes only of a file an adapter may adopt, or one small enough to be an
// LFS pointer.

import { posix } from 'node:path';
import { FILE_TAB_MAX_BYTES } from '@livedoc/document';
import type { VerbContext } from '@livedoc/agent-verbs';
import type { CliIo } from '../../io';
import { LFS_POINTER_MAX_BYTES, LFS_POINTER_START } from '../constants';
import { gitIgnored } from '../git';
import type { LinkFile } from '../link-file';
import { outlinePathOf } from '../mirror-paths';
import { GENERATED_LINE_START, type MirrorTree } from '../mirror-tree';
import { SyncRecord } from '../sync-record';
import type { AdoptCandidate } from './adopt-plan';
import { ignoreMatcher } from './ignore-globs';
import { isGeneratedPath, walkLocalFiles } from './local-files';
import { pathKey } from './native-paths';
import { NATIVE_ADAPTERS } from './registry';

export type AdoptionSurvey = {
  candidates: AdoptCandidate[];
  // Every file of the walk, by `pathKey`.
  present: Map<string, string>;
};

const startsWith = (bytes: Uint8Array, text: string) =>
  new TextDecoder().decode(bytes.subarray(0, text.length * 4)).startsWith(text);

const isMarkdown = (path: string) => posix.extname(path).toLowerCase() === '.md';

const readable = (path: string) =>
  NATIVE_ADAPTERS.some((a) => a.extensions.includes(posix.extname(path).toLowerCase()));

export async function surveyAdoption(input: {
  io: CliIo;
  ctx: VerbContext;
  link: LinkFile;
  tree: MirrorTree;
  // The mirror files the scan found, and the paths native documents and records hold.
  mirrorPaths: readonly string[];
  ownedPaths: ReadonlySet<string>;
}): Promise<AdoptionSurvey> {
  const { io, ctx, link, tree, ownedPaths } = input;
  const walked = await walkLocalFiles(io, link);
  const present = new Map(walked.map((f) => [pathKey(f.path), f.path]));
  const outlines = new Set(input.mirrorPaths.map(outlinePathOf));
  const ignored = ignoreMatcher(link.mirror.ignore);
  let globbed = 0;
  const standing = walked.filter((f) => {
    if (isGeneratedPath(f.path, outlines) || ownedPaths.has(f.path)) return false;
    if (ignored(f.path)) globbed += 1;
    return !ignored(f.path);
  });
  const byGit = await gitIgnored(
    io,
    tree.abs('.'),
    standing.map((f) => f.path),
  );
  const candidates: AdoptCandidate[] = [];
  for (const file of standing) {
    if (byGit.has(file.path)) continue;
    const { path } = file;
    if (file.kind === 'link') {
      candidates.push({ path, ignored: 'link', adapter: null, hash: null });
      continue;
    }
    const size = await io.files.size(tree.abs(path));
    // Gone since the walk listed it: the next pass judges it.
    if (size === null) continue;
    if (size > FILE_TAB_MAX_BYTES) {
      candidates.push({ path, ignored: 'size', adapter: null, hash: null });
      continue;
    }
    const bytes =
      size <= LFS_POINTER_MAX_BYTES || isMarkdown(path) || readable(path)
        ? await tree.readBytes(path)
        : null;
    // Generated Markdown a link wrote where no mirror file names it now (an outline left by a hand-made move).
    if (bytes !== null && startsWith(bytes, GENERATED_LINE_START)) continue;
    if (bytes !== null && startsWith(bytes, LFS_POINTER_START)) {
      candidates.push({ path, ignored: 'lfs', adapter: null, hash: null });
      continue;
    }
    const adapter = NATIVE_ADAPTERS.find((a) => a.adopts({ path, bytes })) ?? null;
    candidates.push({
      path,
      ignored: null,
      adapter,
      hash: adapter === null ? null : await SyncRecord.hashOf(bytes!),
    });
  }
  ctx.log(
    `adopt-survey ${walked.length} files ${candidates.length} local-new ignored glob ${globbed} git ${byGit.size}`,
  );
  return { candidates, present };
}
