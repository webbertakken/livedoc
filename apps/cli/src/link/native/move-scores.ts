// How alike each missing native file and each file found are (docs/specs/027-repositories/native-files.md "Renames
// and moves", How alike): the missing file's base (the bytes its record names, found as a merge finds its base) and
// each unrecorded file of its kind, read by their adapter into text, then scored. Only files that differ from the
// record's bytes are scored; equal bytes pair on their own. A missing file with no base, or a file that does not read,
// has no score.

import { posix } from 'node:path';
import type { VerbContext } from '@livedoc/agent-verbs';
import type { MirrorTree } from '../mirror-tree';
import type { AdoptCandidate } from './adopt-plan';
import { likeness } from './likeness';
import type { MissingFile } from './move-plan';
import type { NativeBases } from './native-bases';

const extensionOf = (path: string) => posix.extname(path).toLowerCase();

export async function alikeScores(input: {
  ctx: VerbContext;
  tree: MirrorTree;
  bases: NativeBases;
  missing: readonly MissingFile[];
  candidates: readonly AdoptCandidate[];
}): Promise<Map<string, Map<string, number>>> {
  const { ctx, tree, bases } = input;
  const scores = new Map<string, Map<string, number>>();
  const texts = new Map<string, string[] | null>();
  for (const { doc, record } of input.missing) {
    const { adapter } = doc;
    const files = input.candidates.filter(
      (c) =>
        c.ignored === null &&
        c.hash !== record.hash &&
        adapter.extensions.includes(extensionOf(c.path)),
    );
    if (files.length === 0) continue;
    const base = await bases.find({
      document: doc.documentId,
      tab: record.tab,
      path: record.path,
      hash: record.hash,
    });
    const baseText = base && (await adapter.textOf(base.bytes, extensionOf(record.path)));
    if (!baseText) {
      ctx.log(`move-no-base ${doc.documentId}`);
      continue;
    }
    const own = new Map<string, number>();
    for (const file of files) {
      if (!texts.has(file.path)) {
        const bytes = await tree.readBytes(file.path);
        texts.set(file.path, bytes && (await adapter.textOf(bytes, extensionOf(file.path))));
      }
      const text = texts.get(file.path);
      if (!text) continue;
      const score = likeness(baseText, text);
      ctx.log(`move-score ${doc.documentId} ${Math.round(score * 1000)}`);
      own.set(file.path, score);
    }
    scores.set(doc.documentId, own);
  }
  return scores;
}
