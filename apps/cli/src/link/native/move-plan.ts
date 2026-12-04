// Planning moves made in the repository (docs/specs/027-repositories/native-files.md "Renames and moves"; the
// blueprint's Phases 4a and 4c): a native document whose recorded file is missing and an unrecorded file of its kind
// holding the same bytes, or a text alike enough, are one move when each is the other's only match. The new path is
// judged as adopting judges one: the folder its directories name, its name, a path no other holds. LiveDoc renamed or
// moved too keeps LiveDoc's place. Pure.

import { posix } from 'node:path';
import type { Coverage } from '../coverage';
import type { LinkFile } from '../link-file';
import type { SyncRecord } from '../sync-record';
import type { SyncAction } from '../sync-plan';
import { SYNC_RENAME_SIMILARITY } from '../constants';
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
  // How alike each missing file's base and each file found are, by document and the file's path (0 to 1).
  alike: ReadonlyMap<string, ReadonlyMap<string, number>>;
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

type Pair = { m: MissingFile; file: AdoptCandidate };
type Ambiguous = { m: MissingFile; files: string[]; shared: boolean };

// The unambiguous pairs (native-files.md "Renames and moves", Only an unambiguous pair moves): equal bytes first, then
// the one file alike enough by its text; several files alike enough, or a file alike enough to several missing ones,
// are no move, and named.
function pairsOf(input: MoveInput): { pairs: Pair[]; ambiguous: Ambiguous[] } {
  const { missing, candidates } = input;
  // Its own kind by the extension: the bytes are judged, whatever an adapter reads in them.
  const ofKind = (m: MissingFile, c: AdoptCandidate) =>
    c.ignored === null && m.doc.adapter.extensions.includes(posix.extname(c.path).toLowerCase());
  const equal = (m: MissingFile, c: AdoptCandidate) => ofKind(m, c) && c.hash === m.record.hash;
  const alike = (m: MissingFile, c: AdoptCandidate) =>
    ofKind(m, c) && (input.alike.get(m.doc.documentId)?.get(c.path) ?? 0) >= SYNC_RENAME_SIMILARITY;
  const pairs: Pair[] = [];
  const ambiguous: Ambiguous[] = [];
  const taken = new Set<string>();
  const judged = new Set<MissingFile>();
  const paired = new Set<MissingFile>();
  for (const match of [equal, alike])
    for (const m of missing) {
      if (judged.has(m)) continue;
      const files = candidates.filter((c) => !taken.has(c.path) && match(m, c));
      if (files.length === 0) continue;
      judged.add(m);
      const [file] = files as [AdoptCandidate];
      // A file another missing one (not paired already) matches as well is no one's.
      const shared = missing.some((o) => o !== m && !paired.has(o) && match(o, file));
      if (files.length > 1 || shared)
        ambiguous.push({ m, files: files.map((f) => f.path).sort(), shared: files.length === 1 });
      else {
        pairs.push({ m, file });
        paired.add(m);
        taken.add(file.path);
      }
    }
  return { pairs, ambiguous };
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
    recordHash: record.hash,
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
  const { pairs, ambiguous } = pairsOf(input);
  for (const { m, file } of pairs) {
    actions.push(judge(input, m, file));
    paired.add(file.path);
    judged.add(m.doc.documentId);
  }
  // Named, then judged as a delete and new documents.
  for (const { m, files, shared } of ambiguous)
    actions.push({
      kind: 'report',
      reason: 'move-ambiguous',
      documentId: m.doc.documentId,
      path: m.record.path,
      files,
      shared,
    });
  return { actions, paired, judged };
}
