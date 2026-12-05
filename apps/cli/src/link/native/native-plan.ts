// Planning the native half of a pass (docs/specs/027-repositories/native-files.md "The sync record", "Sync states",
// "Names and paths"; the blueprint's state table): each native document's record, its file's hash, the api's answer
// and its expected path, to one action, documents in index order. Pure.

import type { MirrorLevel } from '../link-file';
import { remoteTabsOf, type RemoteFact } from '../remote';
import type { RecordRead } from '../sync-records';
import type { PlanInput, SyncAction } from '../sync-plan';
import type { SyncState } from '../sync-state';
import type { FolderHold } from '../mirror-paths';
import type { NativeAdapter } from './native-adapter';
import { nativePathOf, pathKey } from './native-paths';
import { nameProblemOf, nameProblemText } from './portable-name';

/** A document the pass writes as a native file, as the survey found it. */
export type NativeDoc = {
  documentId: string;
  name: string;
  // The folders' names below the covered folder.
  folderPath: readonly string[];
  adapter: NativeAdapter;
  // Its native tab.
  tabId: string;
  // A folder on its path that cannot be a directory.
  hold: FolderHold | null;
  fact: RemoteFact;
  // Null when coverage could not be read (nothing is judged outside it then).
  covered: boolean | null;
  record: RecordRead | undefined;
  // The extension it takes now; null when the api could not be read.
  extension: string | null;
  // The revision its file is recorded at when its adapter names one other than the tab's (a spreadsheet's workbook
  // rev); absent, the native tab's.
  rev?: number;
};

export type NativePlanInput = {
  level: MirrorLevel;
  // In index order.
  docs: readonly NativeDoc[];
  // Main's records, by file id: those of documents not in `docs` are judged for lowering only.
  records: ReadonlyMap<string, RecordRead>;
  // The hash (`sha256:…`) of each file the survey read, by its path relative to the link's dir; null: no file.
  hashes: ReadonlyMap<string, string | null>;
  scope: PlanInput['scope'];
  // `--take file|livedoc <path>`: which side a changed file's document takes whole, by path relative to the link's dir.
  takes: ReadonlyMap<string, 'file' | 'livedoc'>;
};

export type NativePlan = {
  actions: SyncAction[];
  states: Map<string, SyncState | 'transient'>;
};

// The revision a document's file is recorded at: its adapter's, else the native tab's (the survey took the tab from
// the overview's listed tabs, so it is there).
export const revOf = (doc: NativeDoc, fact: Extract<RemoteFact, { kind: 'readable' }>): number =>
  doc.rev ?? remoteTabsOf(fact.overview).find((t) => t.tab.id === doc.tabId)!.rev!;

export function planNative(input: NativePlanInput): NativePlan {
  const { level, docs, records, hashes, scope, takes } = input;
  const takesUsed = new Set<string>();
  const actions: SyncAction[] = [];
  const states = new Map<string, SyncState | 'transient'>();
  const hashAt = (path: string) => hashes.get(path) ?? null;
  const inScope = (documentId: string, paths: readonly (string | null)[]) =>
    scope === null ||
    scope.documents.has(documentId) ||
    paths.some((p) => p !== null && scope.paths.has(p));

  if (level !== 'files') {
    // Lowering: every record's file goes, a changed one stays and is refused (repository-link.md "Lowering").
    for (const read of records.values()) {
      if (read.kind === 'partial') continue;
      const { record } = read;
      if (!inScope(record.document, [record.path])) continue;
      const hash = hashAt(record.path);
      actions.push(
        hash !== null && hash !== record.hash
          ? {
              kind: 'refuse',
              documentId: record.document,
              path: record.path,
              reason: 'lowered-changed',
              detail: level,
              native: true,
            }
          : {
              kind: 'native-remove',
              documentId: record.document,
              name: record.path,
              path: hash === null ? null : record.path,
              reason: 'lowered',
            },
      );
    }
    return { actions, states };
  }

  // The paths claimed this pass, by their case-insensitive key: the first in index order keeps one.
  const claimed = new Map<string, string>();
  for (const doc of docs) {
    const { documentId, name, fact, record } = doc;
    const valid = record?.kind === 'valid' ? record.record : null;
    if (!inScope(documentId, [valid?.path ?? null])) continue;
    const base = { documentId, name };
    if (fact.kind === 'transient') {
      states.set(documentId, 'transient');
      actions.push({
        kind: 'transient',
        ...base,
        failure: fact.failure,
        exit: fact.exit,
        reason: fact.reason,
      });
      continue;
    }
    if (fact.kind === 'unreadable') {
      states.set(documentId, 'unreadable');
      actions.push({ kind: 'report', reason: 'unreadable', documentId, path: valid?.path ?? null });
      continue;
    }
    if (fact.kind === 'trashed' || doc.covered === false) {
      states.set(documentId, 'gone');
      const reason = fact.kind === 'trashed' ? 'trashed' : 'outside';
      const hash = valid ? hashAt(valid.path) : null;
      if (valid && hash !== null && hash !== valid.hash)
        actions.push({
          kind: 'refuse',
          documentId,
          path: valid.path,
          reason: 'gone-changed',
          detail: null,
          native: true,
        });
      else if (record)
        actions.push({
          kind: 'native-remove',
          ...base,
          path: hash === null ? null : valid!.path,
          reason,
        });
      continue;
    }

    if (doc.hold) {
      states.set(documentId, 'new');
      actions.push({
        kind: 'held',
        ...base,
        path: doc.hold.folder,
        broken: 'folder',
        message: doc.hold.fix,
      });
      continue;
    }
    const problem = nameProblemOf(name);
    if (problem) {
      states.set(documentId, 'new');
      actions.push({
        kind: 'held',
        ...base,
        path: valid?.path ?? name,
        broken: 'name',
        message: nameProblemText(problem),
      });
      continue;
    }
    const path = nativePathOf(doc.folderPath, name, doc.extension!);
    const holder = claimed.get(pathKey(path));
    if (holder !== undefined) {
      states.set(documentId, 'new');
      actions.push({ kind: 'held', ...base, path, broken: 'collides', message: holder });
      continue;
    }
    claimed.set(pathKey(path), path);
    const rev = revOf(doc, fact);
    const write = {
      ...base,
      tabId: doc.tabId,
      extension: doc.extension!,
      adapter: doc.adapter.kind,
    };

    if (!valid) {
      if (hashAt(path) === null) {
        states.set(documentId, 'new');
        actions.push({
          kind: 'native-write',
          ...write,
          reason: 'new',
          path,
          from: null,
          rev: { from: null, to: rev },
        });
      } else {
        // A file at its path with no record is this document (native-files.md "A missing or partial record").
        states.set(documentId, 'in-step');
        actions.push({ kind: 'native-rebuild', ...write, path });
      }
      continue;
    }
    const hash = hashAt(valid.path);
    if (hash === null) {
      states.set(documentId, 'deleted');
      actions.push({ kind: 'report', reason: 'deleted', documentId, path: valid.path });
      continue;
    }
    if (hash !== valid.hash) {
      const state = rev === valid.rev ? 'ahead' : 'diverged';
      states.set(documentId, state);
      const take = takes.get(valid.path);
      if (take) takesUsed.add(valid.path);
      // A move never lands on a file LiveDoc did not write (native-files.md "Names and paths").
      if (path !== valid.path && pathKey(path) !== pathKey(valid.path) && hashAt(path) !== null) {
        actions.push({
          kind: 'refuse',
          documentId,
          path: valid.path,
          reason: 'occupied',
          detail: path,
          native: true,
        });
        continue;
      }
      const from = { from: valid.rev, to: rev };
      if (take === 'livedoc')
        actions.push({
          kind: 'native-write',
          ...write,
          reason: 'take',
          path,
          from: path === valid.path ? null : valid.path,
          rev: from,
        });
      else if (state === 'ahead' || take === 'file')
        actions.push({
          kind: 'native-send',
          ...write,
          reason: take === 'file' ? 'take' : 'ahead',
          path,
          from: valid.path,
          baseRev: take === 'file' ? null : valid.rev,
          rev: from,
        });
      else if (!doc.adapter.merge)
        // A kind changed whole merges nothing: both moved is a conflict until a side is taken.
        actions.push({
          kind: 'refuse',
          documentId,
          path: valid.path,
          reason: 'conflict',
          detail: null,
          native: true,
        });
      else
        actions.push({
          kind: 'native-merge',
          ...write,
          path,
          from: valid.path,
          hash: valid.hash,
          rev: from,
        });
      continue;
    }
    const moved = path !== valid.path;
    // A case-only move reads its own file at the new path on a case-insensitive disk.
    if (moved && pathKey(path) !== pathKey(valid.path) && hashAt(path) !== null) {
      // A move never lands on a file LiveDoc did not write (native-files.md "Names and paths").
      states.set(documentId, 'behind');
      actions.push({
        kind: 'refuse',
        documentId,
        path: valid.path,
        reason: 'occupied',
        detail: path,
        native: true,
      });
      continue;
    }
    // Another tab became the native one: its file changes, unless the file holds every tab of its kind (a
    // spreadsheet's sheets, which a replacement makes anew).
    const tabMoved =
      doc.tabId !== valid.tab && !doc.adapter.holdsTab({ kind: doc.adapter.tabKind });
    if (!moved && rev === valid.rev && !tabMoved) {
      states.set(documentId, 'in-step');
      actions.push({ kind: 'native-none', ...base, path, tabId: doc.tabId, rev });
      continue;
    }
    states.set(documentId, 'behind');
    actions.push({
      kind: 'native-write',
      ...write,
      reason: 'behind',
      path,
      from: moved ? valid.path : null,
      rev: { from: valid.rev, to: rev },
    });
  }
  // A take no changed native file held: said, never silently ignored.
  for (const path of takes.keys())
    if (!takesUsed.has(path))
      actions.push({ kind: 'report', reason: 'take-unused', documentId: null, path });
  return { actions, states };
}
