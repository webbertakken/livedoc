// Planning moves made in the repository (docs/specs/027-repositories/native-files.md "Renames and moves"; the
// blueprint's Phase 4a): a native document whose recorded file is missing and an unrecorded file of its kind holding
// the same bytes are one move, when each is the other's only match. The new path is judged as adopting judges one:
// the folder its directories name, its name, a path no other holds. LiveDoc renamed or moved too keeps LiveDoc's
// place. Pure.

import { posix } from 'node:path';
import type { Coverage } from '../coverage';
import type { LinkFile } from '../link-file';
import type { SyncRecord } from '../sync-record';
import type { SyncAction } from '../sync-plan';
import { placeOf, type AdoptCandidate } from './adopt-plan';
import { revOf, type NativeDoc } from './native-plan';
import { nativePathOf, pathKey } from './native-paths';
import { nameProblemOf, nameProblemText } from './portable-name';

/** A native document whose recorded file is missing: its valid record and its native tab's revision now. */
export type MissingFile = { doc: NativeDoc; record: SyncRecord; rev: number };

/** The native documents a plan found missing their recorded file (`report deleted`): read, with a valid record. */
export const missingFilesOf = (
  actions: readonly SyncAction[],
  docs: readonly NativeDoc[],
): MissingFile[] =>
  actions.flatMap((a) => {
    if (a.kind !== 'report' || a.reason !== 'deleted') return [];
    const doc = docs.find((d) => d.documentId === a.documentId)!;
    const fact = doc.fact as Extract<NativeDoc['fact'], { kind: 'readable' }>;
    const record = (doc.record as Extract<NativeDoc['record'], { kind: 'valid' }>).record;
    return [{ doc, record, rev: revOf(fact, doc.tabId) }];
  });

export type MoveInput = {
  link: LinkFile;
  missing: readonly MissingFile[];
  candidates: readonly AdoptCandidate[];
  coveredFolderId: string | null;
  tree: Coverage['tree'];
  // The paths native documents take this pass, by `pathKey`.
  claimed: ReadonlyMap<string, string>;
  // Every file of the walk, by `pathKey`.
  present: ReadonlyMap<string, string>;
};

export type MovePlan = {
  actions: SyncAction[];
  // The files a move took, which adoption leaves.
  paired: Set<string>;
  // The documents a move judged, whose missing file is no delete.
  judged: Set<string>;
};

type Move = Extract<SyncAction, { kind: 'native-move' }>;
type NotMoved = Extract<SyncAction, { kind: 'not-moved' }>;

// A path less its extension: a form that changed moves no document.
const placeKey = (path: string) => pathKey(path.slice(0, path.length - posix.extname(path).length));

const dirsOf = (path: string) =>
  posix.dirname(path) === '.' ? [] : posix.dirname(path).split('/');

// The file that is the record's only match, and the record that is the file's.
function pairsOf(missing: readonly MissingFile[], candidates: readonly AdoptCandidate[]) {
  // Its own kind by the extension: the bytes are the ones the record names, whatever an adapter reads in them.
  const alike = (m: MissingFile, c: AdoptCandidate) =>
    c.ignored === null &&
    c.hash === m.record.hash &&
    m.doc.adapter.extensions.includes(posix.extname(c.path).toLowerCase());
  return missing.flatMap((m) => {
    const files = candidates.filter((c) => alike(m, c));
    if (files.length !== 1) return [];
    const [file] = files as [AdoptCandidate];
    return missing.filter((other) => alike(other, file)).length === 1 ? [{ m, file }] : [];
  });
}

function judge(input: MoveInput, m: MissingFile, file: AdoptCandidate): SyncAction {
  const { doc, record, rev } = m;
  const base = {
    documentId: doc.documentId,
    name: doc.name,
    from: file.path,
    was: record.path,
    tabId: doc.tabId,
    extension: doc.extension!,
    adapter: doc.adapter.kind,
    hash: file.hash!,
    rev: { from: record.rev, to: rev },
  };
  const notMoved = (why: NotMoved['why'], detail: string | null): NotMoved => ({
    kind: 'not-moved',
    documentId: doc.documentId,
    path: file.path,
    was: record.path,
    why,
    detail,
  });
  const livedoc = nativePathOf(doc.folderPath, doc.name, doc.extension!);
  // Renamed or moved in LiveDoc too, elsewhere: LiveDoc's place stands, and the file goes there.
  if (placeKey(livedoc) !== placeKey(record.path) && placeKey(livedoc) !== placeKey(file.path)) {
    const there = input.present.get(pathKey(livedoc));
    if (there !== undefined)
      return {
        kind: 'refuse',
        documentId: doc.documentId,
        path: file.path,
        reason: 'occupied',
        detail: there,
        native: true,
      };
    return { kind: 'native-move', ...base, path: livedoc, rename: null, refile: null, kept: true };
  }
  const dirs = dirsOf(file.path);
  const refiles = dirs.join('/') !== doc.folderPath.join('/');
  let refile: Move['refile'] = null;
  if (refiles) {
    if (input.coveredFolderId === null || input.tree === null) return notMoved('uncovered', null);
    const placed = placeOf(dirs, input.coveredFolderId, input.tree.folders);
    if (!placed.ok) return notMoved('folder', placed.fix);
    refile = {
      placement: { teamId: input.tree.teamId, folderId: placed.folderId },
      create: placed.create,
    };
  }
  const fileName = posix.basename(file.path);
  const name = fileName.slice(0, fileName.length - posix.extname(fileName).length);
  const problem = nameProblemOf(name);
  if (problem) return notMoved('name', nameProblemText(problem));
  // Paired by an extension the adapter writes, which it reads back.
  const to = nativePathOf(dirs, name, doc.adapter.extensionFromPath(file.path, input.link)!);
  const key = pathKey(to);
  const holder = input.claimed.get(key);
  const other =
    holder !== undefined && pathKey(holder) !== pathKey(record.path)
      ? holder
      : key !== pathKey(file.path)
        ? input.present.get(key)
        : undefined;
  if (other !== undefined) return notMoved('collides', other);
  return {
    kind: 'native-move',
    ...base,
    name,
    path: to,
    rename: name === doc.name ? null : name,
    refile,
    kept: false,
  };
}

export function planMoves(input: MoveInput): MovePlan {
  const actions: SyncAction[] = [];
  const paired = new Set<string>();
  const judged = new Set<string>();
  for (const { m, file } of pairsOf(input.missing, input.candidates)) {
    actions.push(judge(input, m, file));
    paired.add(file.path);
    judged.add(m.doc.documentId);
  }
  return { actions, paired, judged };
}
