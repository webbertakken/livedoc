// The native half of a survey (docs/specs/027-repositories/native-files.md; the blueprint's "Behaviour and state"):
// which documents are written as native files, by their native tab's adapter; the extension each takes; and the
// hash of every file a native plan judges (a record's path, a document's expected path). Reads the api only for a
// native document whose extension no valid record names.

import { posix } from 'node:path';
import type { VerbContext } from '@livedoc/agent-verbs';
import type { CliIo } from '../../io';
import { nameSafeId } from '../../sync/pull-file';
import { isCovered, type Coverage } from '../coverage';
import type { LinkFile } from '../link-file';
import type { MirrorTree } from '../mirror-tree';
import { answerOf, withoutTabs, type RemoteFact } from '../remote';
import { SyncRecord } from '../sync-record';
import type { RecordRead } from '../sync-records';
import { indexOrder } from '../sync-plan';
import type { NativeAdapter } from './native-adapter';
import { nativePathOf, nativeTabOf } from './native-paths';
import type { NativeDoc } from './native-plan';
import { NATIVE_ADAPTERS, nativeAdapterOf } from './registry';

export type NativeSurvey = {
  docs: NativeDoc[];
  // Native documents with no other listed tab, or not readable this pass: the native flow alone judges them.
  nativeOnly: Set<string>;
  // Native documents with other listed tabs: their mirror file holds those, without the native tab.
  mirrorExcludes: Map<string, ReadonlySet<string>>;
  // Their facts as the mirror flow reads them: the native tab left out.
  mirrorFacts: Map<string, RemoteFact>;
  hashes: Map<string, string | null>;
};

const adapterOfPath = (path: string): NativeAdapter | null =>
  NATIVE_ADAPTERS.find((a) => a.extensions.includes(posix.extname(path).toLowerCase())) ?? null;

// The tabs a document lists as its own: in scope, and no drawing tab (which its text document's file holds).
const listedTabs = (fact: Extract<RemoteFact, { kind: 'readable' }>) =>
  fact.overview.tabs.flatMap((t) => (t.outOfScope || t.drawingOf ? [] : [t.tab]));

export async function surveyNative(input: {
  io: CliIo;
  ctx: VerbContext;
  link: LinkFile;
  host: string;
  tree: MirrorTree;
  coverage: Coverage;
  // Every document the pass read, by id: covered ones and recorded ones.
  remote: Map<string, RemoteFact>;
  records: ReadonlyMap<string, RecordRead>;
}): Promise<NativeSurvey> {
  const { ctx, link, host, tree, coverage, remote, records } = input;
  const hashes = new Map<string, string | null>();
  const hash = async (path: string) => {
    if (hashes.has(path)) return;
    const bytes = await tree.readBytes(path);
    hashes.set(path, bytes === null ? null : await SyncRecord.hashOf(bytes));
  };
  const docs: NativeDoc[] = [];
  const keys = new Map<string, { path: readonly string[]; name: string }>();
  const order = indexOrder((id) => keys.get(id)!);
  const nativeOnly = new Set<string>();
  const mirrorExcludes = new Map<string, ReadonlySet<string>>();
  const mirrorFacts = new Map<string, RemoteFact>();

  if (link.mirror.level !== 'files') {
    for (const read of records.values()) if (read.kind === 'valid') await hash(read.record.path);
    return { docs, nativeOnly, mirrorExcludes, mirrorFacts, hashes };
  }

  for (const [documentId, fact] of remote) {
    const record = records.get(nameSafeId(documentId));
    const valid = record?.kind === 'valid' ? record.record : null;
    const covering = coverage.documents.find((d) => d.id === documentId);
    let adapter: NativeAdapter | null;
    let tabId: string;
    let name: string;
    if (fact.kind === 'readable') {
      const listed = listedTabs(fact);
      const tab = nativeTabOf(valid?.tab ?? null, listed);
      adapter = tab === null ? null : nativeAdapterOf(tab.kind);
      if (adapter === null) continue;
      tabId = tab!.id;
      name = fact.overview.document.name;
      const held = new Set(
        listed.filter((t) => t.id === tabId || adapter!.holdsTab(t)).map((t) => t.id),
      );
      if (held.size === listed.length) nativeOnly.add(documentId);
      else {
        mirrorExcludes.set(documentId, held);
        mirrorFacts.set(documentId, withoutTabs(fact, held));
      }
    } else {
      // Not readable this pass: native only while a valid record says it was written as one.
      adapter = valid === null ? null : adapterOfPath(valid.path);
      if (adapter === null) continue;
      tabId = valid!.tab;
      nativeOnly.add(documentId);
      name = covering?.name ?? posix.basename(valid!.path, posix.extname(valid!.path));
    }
    let docFact = fact;
    let extension: string | null =
      valid === null ? null : adapter.extensionFromPath(valid.path, link);
    let rev: number | undefined;
    if (fact.kind === 'readable') {
      try {
        if (extension === null)
          extension = await adapter.extensionOf(ctx, { documentId, tabId }, link);
        if (adapter.revisionOf) rev = await adapter.revisionOf(ctx, { documentId, tabId });
      } catch (err) {
        docFact = answerOf(ctx, documentId, err, host);
      }
    }
    const folderPath = covering?.folderPath ?? [];
    if (valid) await hash(valid.path);
    if (extension !== null) await hash(nativePathOf(folderPath, name, extension));
    ctx.log(`native ${documentId} ${tabId} ${extension ?? '-'}`);
    keys.set(documentId, { path: folderPath, name });
    docs.push({
      documentId,
      name,
      folderPath,
      hold: covering?.hold ?? null,
      adapter,
      tabId,
      fact: docFact,
      covered: isCovered(coverage, documentId),
      record,
      extension,
      ...(rev === undefined ? {} : { rev }),
    });
  }
  docs.sort((a, b) => order(a.documentId, b.documentId));
  return { docs, nativeOnly, mirrorExcludes, mirrorFacts, hashes };
}
