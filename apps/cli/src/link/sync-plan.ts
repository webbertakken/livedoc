// Planning a pass (docs/specs/027-repositories/repository-link.md): the scan, the coverage, what
// the api answered and what the local sync state recorded, to one action per document and per refused or reported
// file, documents in index order (RL41), then the files that name no readable document, by path. Pure. A document
// with no answer this pass (a pass narrowed to another) gets no action.

import { posix } from 'node:path';
import type { OverviewView } from '@livedoc/api-schema';
import type { Coverage } from './coverage';
import { isCovered } from './coverage';
import type { MirrorLevel } from './link-file';
import type { MirrorFile } from './mirror-file';
import { mirrorPathCandidates, mirrorPathFor } from './mirror-paths';
import type { ScannedFile, TabHashes } from './mirror-scan';
import { recordedStateOf, type RecordedDocument } from './recorded-state';
import { remoteTabsOf, type RemoteFact } from './remote';
import { isLocallyChanged, syncStateOf, type SyncState } from './sync-state';
import type { DeleteGate } from './native/delete-gate';
import type { MergeConflict, UnappliedItem } from './native/native-adapter';

export type RefuseReason =
  | 'ahead'
  | 'diverged'
  | 'gone-changed'
  | 'lowered-changed'
  | 'conflicted'
  | 'invalid'
  | 'foreign-host'
  | 'duplicate'
  // A native file sent back that the api refused: one that does not read (`unreadable-file`), or not an Editor's.
  | 'unreadable-file'
  | 'not-sent'
  // A native file of a kind changed whole, changed here and in LiveDoc: nothing sent or written until `--take`.
  | 'conflict'
  // A delete the api refused (native-files.md "Deletes").
  | 'not-deleted'
  // `--relocate` found a file it did not write at the target (E16a).
  | 'occupied';

// Why a `local-new` file is not adopted (native-files.md "Adopting files").
export type NotAdoptedWhy =
  | 'link'
  | 'size'
  | 'lfs'
  | 'folder'
  | 'name'
  | 'collides'
  | 'refused'
  | 'failed'
  | 'changed'
  | 'pending'
  | 'uncovered';

// A tab as a write line names it: its revision before (null: new) and now.
export type TabMove = { id: string; name: string; from: number | null; to: number };

type Doc = { documentId: string; name: string };
export type SyncAction =
  | (Doc & { kind: 'none'; path: string | null })
  | (Doc & {
      kind: 'write';
      reason: 'new' | 'behind';
      // Relative to the mirror directory; null at `index` and `none`.
      path: string | null;
      tabs: TabMove[];
    })
  | (Doc & { kind: 'remove'; path: string | null; reason: 'trashed' | 'outside' })
  // A mirror file the level no longer writes, or (`superseded`) one whose document is now its native file.
  | (Doc & { kind: 'lower'; path: string; superseded?: true })
  | (Doc & { kind: 'transient'; failure: string; exit: 6 | 7; reason: string })
  // `automatic`: a move out of a slugged directory into its folder's name, made without --relocate.
  | (Doc & { kind: 'relocate'; path: string; to: string; automatic?: true })
  // A new document whose mirror path a conflicted or invalid file holds: written nowhere until that file is fixed.
  // A native document whose name is no file name (`name`), or whose path another document holds (`collides`).
  | (Doc & {
      kind: 'held';
      path: string;
      broken: 'conflicted' | 'invalid' | 'name' | 'collides' | 'folder';
      // The parse failure of an invalid file; the fix of a name; the path that holds a colliding one.
      message: string | null;
    })
  // Native files (native-files.md): written from the adapter, the old path removed when it moved (`from`).
  | (Doc & {
      kind: 'native-write';
      // `take`: LiveDoc's bytes over a file changed here (`--take livedoc`); `restored`: a file deleted here while
      // LiveDoc changed its document (native-files.md "Deletes": an edit outranks a delete).
      reason: 'new' | 'behind' | 'take' | 'restored';
      path: string;
      from: string | null;
      tabId: string;
      extension: string;
      adapter: string;
      rev: { from: number | null; to: number };
      // Once written: how many changes in LiveDoc its bytes do not hold (a PDF the command line could not bake).
      lacks?: number;
    })
  // A file at a native document's path with no record: read and compared, its record rebuilt when equal.
  | (Doc & {
      kind: 'native-rebuild';
      path: string;
      tabId: string;
      extension: string;
      adapter: string;
    })
  // A native file changed here, sent back whole (native-files.md "A text document"): from the record's revision when
  // only the file moved (`ahead`), or over whatever LiveDoc holds (`take`: `--take file`). Its bytes then written at
  // `path`, the file at `from` removed when it moved.
  | (Doc & {
      kind: 'native-send';
      reason: 'ahead' | 'take';
      path: string;
      from: string;
      tabId: string;
      extension: string;
      adapter: string;
      baseRev: number | null;
      rev: { from: number; to: number };
      /** Once sent: the tab's threads the file lacks, kept resolved, or (taken) removed. */
      threads?: {
        resolved: number;
        removed: number;
        repliesRemoved: { author: string; words: string }[];
        conflicts: MergeConflict[];
      };
    })
  // A file changed here and in LiveDoc, merged by its text (native-files.md "A text document", both moved): the file
  // at `from` (its record's path, `hash` its bytes then; null with no record), rewritten at `path` when nothing is
  // left unapplied. Once
  // acted, `merged` says what the merge did.
  | (Doc & {
      kind: 'native-merge';
      path: string;
      from: string;
      tabId: string;
      extension: string;
      adapter: string;
      hash: string | null;
      rev: { from: number; to: number };
      merged?: {
        conflicts: MergeConflict[];
        unapplied: UnappliedItem[];
        written: boolean;
        baseless: boolean;
        /** Threads the file removed, resolved in LiveDoc rather than deleted. */
        threadsResolved: number;
        repliesRemoved: { author: string; words: string }[];
      };
    })
  | (Doc & { kind: 'native-none'; path: string; tabId: string; rev: number })
  // A native file moved in the repository (native-files.md "Renames and moves"): found at `from` with the bytes its
  // record at `was` names; the document renamed and refiled as the new path says (`kept`: LiveDoc renamed or moved it
  // too, and its place stands), then the file written at `path` when LiveDoc moved on or the form moves it.
  | (Doc & {
      kind: 'native-move';
      path: string;
      from: string;
      was: string;
      tabId: string;
      extension: string;
      adapter: string;
      // The file's bytes; the record's, which differ when the file changed as it moved.
      hash: string;
      recordHash: string;
      rename: string | null;
      // Once acted: a file changed as it moved, sent or merged after the move.
      then?: SyncAction;
      refile: { placement: { teamId: string | null; folderId: string }; create: string[] } | null;
      kept: boolean;
      rev: { from: number; to: number };
    })
  // A move held back: nothing renamed or moved, the record kept (native-files.md "Renames and moves").
  | {
      kind: 'not-moved';
      documentId: string;
      path: string;
      was: string;
      why: 'folder' | 'name' | 'collides' | 'uncovered';
      // The fix of a name or folder, or the path that holds a colliding one.
      detail: string | null;
    }
  | (Doc & {
      kind: 'native-remove';
      // The file to remove; null when only the record goes.
      path: string | null;
      reason: 'trashed' | 'outside' | 'lowered';
    })
  | {
      kind: 'refuse';
      documentId: string | null;
      path: string;
      reason: RefuseReason;
      // The parse failure, the other host, or the other file (at `occupied`, the file at the target).
      detail: string | null;
      // A native file, whose change is kept until folding back is built (native-files.md "Sync states").
      native?: true;
    }
  // A `local-new` file to adopt (native-files.md "Adopting files"): its document made in `placement` below the folders
  // `create` names, then its file written at `to` as the document downloads.
  | {
      kind: 'adopt';
      documentId: null;
      path: string;
      to: string;
      name: string;
      adapter: string;
      placement: { teamId: string | null; folderId: string };
      create: string[];
      hash: string;
    }
  // A file not adopted: each with its path, or `count` of them in one line (`pending`, `uncovered`).
  | {
      kind: 'not-adopted';
      documentId: null;
      path: string | null;
      why: NotAdoptedWhy;
      // The fix of a name or folder, the path that holds a colliding one, the api's words, the failure.
      detail: string | null;
      count: number;
    }
  // An unreadable document with no file has no path.
  | {
      kind: 'report';
      // `deleted`: a recorded native file missing from the work tree, its delete held where it does not act (`gate`),
      // or left to a whole pass (no `gate`).
      // `take-unused`: a `--take` path no changed native file holds.
      // `halted`: no file the link wrote is left under its directory; the pass acts on nothing.
      // `move-ambiguous`: `files` each alike enough to the missing file at `path` (or, `shared`, one file alike enough
      // to several): no move; judged as a delete and new documents.
      reason: 'unreadable' | 'local-new' | 'deleted' | 'take-unused' | 'halted' | 'move-ambiguous';
      documentId: string | null;
      path: string | null;
      gate?: Exclude<DeleteGate, { acts: true }>;
      files?: string[];
      shared?: boolean;
    }
  // A document whose file was deleted here, to the Trash (native-files.md "Deletes"); `path` the record's.
  | (Doc & { kind: 'native-trash'; path: string })
  // A folder its documents all left in this pass, once each of their deletes went through (`documents`). Once acted,
  // `refused` holds the api's words, or `failure` the failure, when it stayed.
  | {
      kind: 'folder-remove';
      documentId: null;
      folderId: string;
      name: string;
      path: string;
      documents: string[];
      refused?: string;
      failure?: string;
      // A delete it waited on did not go through: the folder stays, and says nothing of its own.
      skipped?: true;
    };

export type PlanInput = {
  level: MirrorLevel;
  scan: readonly ScannedFile[];
  coverage: Coverage;
  remote: ReadonlyMap<string, RemoteFact>;
  recorded: Readonly<Record<string, RecordedDocument>>;
  // Documents written as a native file alone (native-files.md): the mirror flow leaves them, their mirror file
  // superseded.
  nativeOnly: ReadonlySet<string>;
  // A narrowed pass: these documents and these files only.
  scope: { documents: ReadonlySet<string>; paths: ReadonlySet<string> } | null;
};

// Each decided document's state and name, in index order.
export type Plan = {
  actions: SyncAction[];
  states: Map<string, SyncState | 'transient'>;
  names: Map<string, string>;
};

type Tracked = Extract<ScannedFile, { class: 'tracked' }>;

// The remote tabs against what was recorded: every tab, with its revision before when it had one.
function tabMoves(overview: OverviewView, before: Record<string, number>): TabMove[] {
  return remoteTabsOf(overview).map((t) => ({
    id: t.tab.id,
    name: t.tab.name,
    from: before[t.tab.id] ?? null,
    to: t.rev!,
  }));
}

const revsOf = (file: MirrorFile) =>
  Object.fromEntries(Object.entries(file.livedocSync.tabs).map(([id, t]) => [id, t.rev]));

// The index order (RL41): folder path, then name, then id, in code units.
export function indexOrder(keyOf: (id: string) => { path: readonly string[]; name: string }) {
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return (a: string, b: string) => {
    const [x, y] = [keyOf(a), keyOf(b)];
    for (let i = 0; i < Math.min(x.path.length, y.path.length); i++) {
      const c = cmp(x.path[i]!, y.path[i]!);
      if (c !== 0) return c;
    }
    return x.path.length - y.path.length || cmp(x.name, y.name) || cmp(a, b);
  };
}

export function planSync(input: PlanInput): Plan {
  const { level, scan, coverage, remote, recorded, scope, nativeOnly } = input;
  const states = new Map<string, SyncState | 'transient'>();
  const names = new Map<string, string>();
  const inScope = (documentId: string | null, path: string | null) =>
    scope === null ||
    (documentId !== null && scope.documents.has(documentId)) ||
    (path !== null && scope.paths.has(path));
  const tracked = scan.filter((s): s is Tracked => s.class === 'tracked');
  const taken = new Set(scan.map((s) => s.path));
  const fileOf = new Map(level === 'files' ? tracked.map((t) => [t.file.document.id, t]) : []);
  // The paths a conflicted or invalid file holds: a new document whose path one holds is held back.
  type Broken = { broken: 'conflicted' | 'invalid'; message: string | null };
  const broken = new Map<string, Broken>();
  for (const s of scan) {
    if (s.class === 'conflicted') broken.set(s.path, { broken: 'conflicted', message: null });
    if (s.class === 'invalid') broken.set(s.path, { broken: 'invalid', message: s.message });
  }
  // A document a duplicate file names is never written again beside them (RL11).
  const named = new Set(scan.flatMap((s) => (s.class === 'duplicate' ? [s.documentId] : [])));

  // A document's name: as the api answered it, else as its file, its coverage or its record knows it.
  const nameOf = (id: string) => {
    const fact = remote.get(id);
    if (fact?.kind === 'readable') return fact.overview.document.name;
    return (
      fileOf.get(id)?.file.document.name ??
      coverage.documents.find((d) => d.id === id)?.name ??
      recorded[id]?.name ??
      id
    );
  };
  const keyOf = (id: string) => ({
    path: coverage.documents.find((d) => d.id === id)?.folderPath ?? [],
    name: nameOf(id),
  });

  const ids = new Set([
    ...coverage.documents.map((d) => d.id),
    ...(level === 'files' ? fileOf.keys() : Object.keys(recorded)),
  ]);
  const ordered = [...ids]
    .filter(
      (id) => remote.has(id) && !nativeOnly.has(id) && inScope(id, fileOf.get(id)?.path ?? null),
    )
    .sort(indexOrder(keyOf));

  const documentActions: SyncAction[] = [];
  for (const documentId of ordered) {
    const fact = remote.get(documentId)!;
    const covered = isCovered(coverage, documentId);
    const file = fileOf.get(documentId);
    const name = nameOf(documentId);
    const doc = { documentId, name };
    const state = file
      ? syncStateOf({ file: file.file, hashes: file.hashes, remote: fact, covered }).state
      : level === 'files'
        ? recordedStateOf({ remote: fact, covered, recorded: undefined })
        : recordedStateOf({ remote: fact, covered, recorded: recorded[documentId] });
    states.set(documentId, state);
    names.set(documentId, name);
    const path = file?.path ?? null;
    if (state === 'transient') {
      const { failure, exit, reason } = fact as Extract<RemoteFact, { kind: 'transient' }>;
      documentActions.push({ kind: 'transient', ...doc, failure, exit, reason });
      continue;
    }
    if (state === 'unreadable') {
      documentActions.push({
        kind: 'report',
        reason: 'unreadable',
        documentId,
        path,
      });
      continue;
    }
    if (state === 'gone') {
      const reason = fact.kind === 'trashed' ? 'trashed' : 'outside';
      if (file && isLocallyChanged(file.file, file.hashes))
        documentActions.push({
          kind: 'refuse',
          documentId,
          path: file.path,
          reason: 'gone-changed',
          detail: null,
        });
      else if (file || recorded[documentId])
        documentActions.push({ kind: 'remove', ...doc, path, reason });
      continue;
    }
    if (state === 'ahead' || state === 'diverged') {
      documentActions.push({
        kind: 'refuse',
        documentId,
        path: path!,
        reason: state,
        detail: null,
      });
      continue;
    }
    const covering = coverage.documents.find((d) => d.id === documentId);
    const folderPath = covering?.folderPath ?? [];
    // A folder that cannot be a directory holds the document where it is (native-files.md "Names and paths").
    if (level === 'files' && covering?.hold) {
      const { folder, fix } = covering.hold;
      documentActions.push({ kind: 'held', ...doc, path: folder, broken: 'folder', message: fix });
      continue;
    }
    if (level === 'files' && file) {
      taken.delete(file.path);
      const expected = mirrorPathFor({ id: documentId, name }, folderPath, taken);
      taken.add(file.path);
      if (expected !== file.path) {
        // Reserved, so a second document renamed to the same name steps aside (E16b) instead of moving onto it.
        taken.add(expected);
        // Only its directories differ, slugged as they once were: moved once without --relocate (repository-link.md).
        const legacy = posix.join(...(covering?.legacyFolderPath ?? []));
        const automatic =
          posix.dirname(file.path) === legacy &&
          posix.basename(file.path) === posix.basename(expected);
        documentActions.push({
          kind: 'relocate',
          ...doc,
          path: file.path,
          to: expected,
          ...(automatic ? { automatic: true as const } : {}),
        });
      }
    }
    if (state === 'in-step') {
      documentActions.push({ kind: 'none', ...doc, path });
      continue;
    }
    if (level === 'files' && !file && named.has(documentId)) continue;
    const before = file
      ? revsOf(file.file)
      : Object.fromEntries(
          Object.entries(recorded[documentId]?.tabs ?? {}).map(([id, t]) => [id, t.rev]),
        );
    let target: string | null = path;
    if (level === 'files' && !file) {
      const candidates = mirrorPathCandidates({ id: documentId, name }, folderPath);
      // The first path no other document holds is the document's; a broken file there holds it back.
      const own = candidates.find((c) => !taken.has(c) || broken.has(c)) ?? candidates.at(-1)!;
      const holding = broken.get(own);
      if (holding) {
        documentActions.push({ kind: 'held', ...doc, path: own, ...holding });
        continue;
      }
      target = own;
      taken.add(target);
    }
    documentActions.push({
      kind: 'write',
      ...doc,
      reason: state === 'new' ? 'new' : 'behind',
      path: target,
      tabs: tabMoves((fact as Extract<RemoteFact, { kind: 'readable' }>).overview, before),
    });
  }

  const fileActions: SyncAction[] = [];
  for (const s of scan) {
    if (!inScope(s.class === 'tracked' ? s.file.document.id : null, s.path)) continue;
    if (s.class === 'tracked') {
      const { id, name } = s.file.document;
      const superseded = level === 'files' && nativeOnly.has(id);
      if (level === 'files' && !superseded) continue;
      fileActions.push(
        isLocallyChanged(s.file, s.hashes)
          ? {
              kind: 'refuse',
              documentId: id,
              path: s.path,
              reason: 'lowered-changed',
              detail: level,
            }
          : {
              kind: 'lower',
              documentId: id,
              name,
              path: s.path,
              ...(superseded ? { superseded: true as const } : {}),
            },
      );
    } else if (s.class === 'local-new')
      fileActions.push({ kind: 'report', reason: 'local-new', documentId: null, path: s.path });
    else
      fileActions.push({
        kind: 'refuse',
        documentId: s.class === 'duplicate' ? s.documentId : null,
        path: s.path,
        reason: s.class,
        detail:
          s.class === 'invalid'
            ? s.message
            : s.class === 'foreign-host'
              ? s.host
              : s.class === 'duplicate'
                ? s.other
                : null,
      });
  }
  return { actions: [...documentActions, ...fileActions], states, names };
}

export type { TabHashes };
