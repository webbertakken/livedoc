// A branch's sync records on disk (docs/specs/027-repositories/native-files.md "The sync record"): read from
// `.livedoc/main/` or `.livedoc/branches/<branch>/` beside the link file, each valid or partial with why, and written
// only inside `.livedoc/`, only when their bytes change. Records of other branches are never read or touched here.

import { posix } from 'node:path';
import type { CliIo } from '../io';
import { SYNC_RECORDS_DIR } from './constants';
import { byName } from './find-links';
import { insideGuard } from './inside-guard';
import type { LinkFile } from './link-file';
import { SyncRecord, type SyncRecordRejection } from './sync-record';

export type RecordRead =
  | { kind: 'valid'; record: SyncRecord }
  // `path`: the record file's, relative to the link root.
  | { kind: 'partial'; path: string; reason: SyncRecordRejection };

export type RecordsRead = {
  // By the record file's name: a document id made name-safe.
  records: Map<string, RecordRead>;
  // Entries in the branch's directory that are no record file, relative to the link root, in name order.
  ignored: string[];
};

const RECORD_SUFFIX = '.json';

// A path compared as a case-insensitive disk compares it.
export const pathKey = (path: string) => path.normalize('NFC').toLowerCase();

export async function readSyncRecords(
  io: CliIo,
  link: LinkFile,
  branch: string | null,
): Promise<RecordsRead> {
  const dirRel = posix.dirname(SyncRecord.pathOf(branch, 'x'));
  const dir = posix.join(link.root, dirRel);
  const records = new Map<string, RecordRead>();
  const ignored: string[] = [];
  const entries = [...((await io.files.list(dir)) ?? [])].sort(byName);
  for (const entry of entries) {
    const rel = posix.join(dirRel, entry.name);
    if (entry.kind !== 'file' || !entry.name.endsWith(RECORD_SUFFIX)) {
      ignored.push(rel);
      continue;
    }
    const text = await io.files.read(posix.join(dir, entry.name));
    // Gone since the listing (a checkout running beside the sync): no record.
    if (text === null) continue;
    const fileId = entry.name.slice(0, -RECORD_SUFFIX.length);
    const parsed = SyncRecord.parse(text, fileId);
    records.set(
      fileId,
      parsed.ok
        ? { kind: 'valid', record: parsed.record }
        : { kind: 'partial', path: rel, reason: parsed.reason },
    );
  }
  // Two records naming one path (as a case-insensitive disk sees it) are neither trusted.
  const byPath = new Map<string, string[]>();
  for (const [id, read] of records)
    if (read.kind === 'valid') {
      const key = pathKey(read.record.path);
      byPath.set(key, [...(byPath.get(key) ?? []), id]);
    }
  for (const ids of byPath.values())
    if (ids.length > 1)
      for (const id of ids)
        records.set(id, {
          kind: 'partial',
          path: posix.join(dirRel, `${id}${RECORD_SUFFIX}`),
          reason: 'path',
        });
  return { records, ignored };
}

export type RecordTree = {
  // True when it wrote, false when the record already held these bytes.
  write(branch: string | null, record: SyncRecord): Promise<boolean>;
  remove(branch: string | null, documentId: string): Promise<void>;
};

export function recordTree(io: CliIo, link: LinkFile): RecordTree {
  const base = posix.join(link.root, SYNC_RECORDS_DIR);
  // Rooted at the link root, so a `.livedoc` that is itself a symbolic link is caught too.
  const guard = insideGuard(io, link.root);
  const abs = (branch: string | null, documentId: string) =>
    posix.join(link.root, SyncRecord.pathOf(branch, documentId));
  // Each directory from the record's up to `.livedoc/` itself that holds nothing now; one already gone is passed.
  const prune = async (dir: string) => {
    const chain: string[] = [];
    for (let at = dir; at !== base; at = posix.dirname(at)) chain.push(at);
    for (const at of [...chain, base]) {
      const entries = await io.files.list(at);
      if (entries === null) continue;
      if (entries.length > 0) return;
      await io.files.remove(at);
    }
  };
  return {
    write: async (branch, record) => {
      const path = abs(branch, record.document);
      await guard(path);
      const text = SyncRecord.text(record);
      if ((await io.files.read(path)) === text) return false;
      await io.files.mkdir(posix.dirname(path));
      await io.files.write(path, text);
      return true;
    },
    remove: async (branch, documentId) => {
      const path = abs(branch, documentId);
      await guard(path);
      if ((await io.files.read(path)) === null) return;
      await io.files.remove(path);
      await prune(posix.dirname(path));
    },
  };
}
