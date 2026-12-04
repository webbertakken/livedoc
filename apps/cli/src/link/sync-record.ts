// The sync record (docs/specs/027-repositories/native-files.md "The sync record"): one committed file per document
// and branch, naming the native file's path, the document, its native tab, the document branch, the revision the
// file holds and the hash of its bytes. Written as one line of JSON in the spec's key order, so equal records are
// equal bytes; read from a repository anyone may have written, so every field is checked before it is trusted. Pure.

import { sha256Hex } from '@livedoc/api-schema';
import { INDEX_FILE_NAME, SYNC_RECORD_MAX_BYTES, SYNC_RECORDS_DIR } from './constants';
import { nameSafeId } from '../sync/pull-file';

export type SyncRecord = {
  // Relative to the link's `dir`, POSIX separators.
  readonly path: string;
  readonly document: string;
  readonly tab: string;
  // The document branch; absent for main.
  readonly branch?: string;
  readonly rev: number;
  // `sha256:` and the hex of the file's bytes.
  readonly hash: string;
  // Kept out of git (committed-files.md).
  readonly git?: 'out';
};

export type SyncRecordRejection = 'json' | 'shape' | 'document' | 'path' | 'size';

const KEYS = ['path', 'document', 'tab', 'branch', 'rev', 'hash', 'git'] as const;
const HASH = /^sha256:[0-9a-f]{64}$/;
// The suffixes of the files a link generates, never a document's file (native-files.md "Generated files").
const GENERATED = ['.livedoc.json', '.livedoc.md', '.livedoc.svg'];

// A control character (below space, or DEL).
const hasControl = (text: string) =>
  [...text].some((c) => c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f);

// A path inside the link's dir: relative, POSIX, no empty, `.` or `..` segment, no dot file or directory, no control
// character, and no generated file.
function isRecordPath(path: string): boolean {
  if (path === '' || path.includes('\\') || hasControl(path)) return false;
  const segments = path.split('/');
  if (segments.some((s) => s === '' || s.startsWith('.'))) return false;
  if (path === INDEX_FILE_NAME) return false;
  return !GENERATED.some((suffix) => path.endsWith(suffix));
}

// A git branch name, as `git check-ref-format --branch` takes one, kept to what a directory can hold.
export function isBranchName(name: string): boolean {
  if (name === '' || name.includes('..') || name.includes('@{')) return false;
  if (hasControl(name) || /[ ~^:?*[\\]/.test(name)) return false;
  return name
    .split('/')
    .every((s) => s !== '' && !s.startsWith('.') && !s.endsWith('.lock') && !s.endsWith('.'));
}

const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';

function shapeOf(value: unknown): SyncRecord | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (Object.keys(v).some((key) => !(KEYS as readonly string[]).includes(key))) return null;
  const { path, document, tab, branch, rev, hash, git } = v;
  if (typeof path !== 'string' || !isText(document) || !isText(tab)) return null;
  if (typeof rev !== 'number' || !Number.isSafeInteger(rev) || rev < 0) return null;
  if (typeof hash !== 'string' || !HASH.test(hash)) return null;
  if (branch !== undefined && (typeof branch !== 'string' || !isBranchName(branch))) return null;
  if (git !== undefined && git !== 'out') return null;
  return {
    path,
    document,
    tab,
    ...(branch === undefined ? {} : { branch }),
    rev,
    hash,
    ...(git === undefined ? {} : { git }),
  };
}

export const SyncRecord = {
  /** The record's one line, its keys in the spec's order. */
  text: (record: SyncRecord): string => `${JSON.stringify(record, KEYS as unknown as string[])}\n`,

  /**
   * A record read from its file, named `<fileId>.json`: valid, or why not. A record that is not valid is no record:
   * the sync rebuilds it (native-files.md "A missing or partial record is rebuilt").
   */
  parse: (
    text: string,
    fileId: string,
  ): { ok: true; record: SyncRecord } | { ok: false; reason: SyncRecordRejection } => {
    if (new TextEncoder().encode(text).byteLength > SYNC_RECORD_MAX_BYTES)
      return { ok: false, reason: 'size' };
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      return { ok: false, reason: 'json' };
    }
    const record = shapeOf(value);
    if (record === null) return { ok: false, reason: 'shape' };
    if (nameSafeId(record.document) !== fileId) return { ok: false, reason: 'document' };
    if (!isRecordPath(record.path)) return { ok: false, reason: 'path' };
    return { ok: true, record };
  },

  /** Where a document's record for a branch (null: main) lives, relative to the link's root. */
  pathOf: (branch: string | null, documentId: string): string =>
    branch === null
      ? `${SYNC_RECORDS_DIR}/main/${nameSafeId(documentId)}.json`
      : `${SYNC_RECORDS_DIR}/branches/${branch}/${nameSafeId(documentId)}.json`,

  /** The hash a record holds of a file's bytes. */
  hashOf: async (bytes: Uint8Array<ArrayBuffer>): Promise<string> =>
    `sha256:${await sha256Hex(bytes)}`,
} as const;
