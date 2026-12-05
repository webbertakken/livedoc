// What a pass prints, one line per action (docs/specs/027-repositories/repository-link.md "Output
// lines", final copy), then the totals. A document in step prints nothing of its own; it counts in the totals.

import type { MirrorLevel } from './link-file';
import type { SyncAction, TabMove } from './sync-plan';
import { FILE_TAB_MAX_BYTES, plural } from '@livedoc/document';
import { oneLine } from '../output/one-line';
import { TRASH_RETENTION_DAYS } from '@livedoc/api-schema';
import type { MergeConflict } from './native/native-adapter';
import { NATIVE_ADAPTERS } from './native/registry';

// What a merge of the adapter's files merges, as the report says it.
const mergesOf = (adapter: string) => NATIVE_ADAPTERS.find((a) => a.kind === adapter)!.merges;

// What a native file is read as, by its extension: "a text document", "a spreadsheet", "a PDF document".
const nounOfPath = (path: string) => {
  const extension = path.slice(path.lastIndexOf('.')).toLowerCase();
  return NATIVE_ADAPTERS.find((a) => a.extensions.includes(extension))!.noun;
};

export type LineContext = {
  // A path relative to the mirror directory, as the working directory reaches it.
  pathOf: (rel: string) => string;
  level: MirrorLevel;
  relocate: boolean;
  linkHost: string;
  // A dry run says what a pass would adopt.
  dryRun: boolean;
};

export type Totals = {
  inStep: number;
  written: number;
  removed: number;
  refused: number;
  unreadable: number;
};

const quoted = (name: string) => JSON.stringify(name);

function writeLine(action: Extract<SyncAction, { kind: 'write' }>, lc: LineContext): string {
  const head = `${action.path === null ? '' : `${lc.pathOf(action.path)}  `}${quoted(action.name)}`;
  if (action.reason === 'new') {
    const revs = action.tabs.map((t) => t.to).join(',');
    return `+ ${head} · ${plural(action.tabs.length, 'tab')}${revs ? ` · rev ${revs}` : ''}`;
  }
  const moved = action.tabs.filter((t: TabMove) => t.from !== t.to);
  if (moved.length === 0) return `~ ${head}`;
  const revs = moved.map((t) => (t.from === null ? `${t.to}` : `${t.from}→${t.to}`)).join(', ');
  return `~ ${head} · ${moved.map((t) => oneLine(t.name)).join(', ')} · rev ${revs}`;
}

// A native file's refusal: its change is kept, never written over (native-files.md "A text document").
function nativeRefuseLine(
  action: Extract<SyncAction, { kind: 'refuse' }>,
  lc: LineContext,
): string {
  const p = lc.pathOf(action.path);
  switch (action.reason) {
    // Only the file moved is sent; a change made while the pass ran is read as both moved.
    case 'diverged':
      return `! ${p}: changed here and in LiveDoc while the sync ran; kept, never written over, and merged at the next sync`;
    case 'gone-changed':
      return `! ${p}: gone from the link, but changed here; kept. Delete it to let it go`;
    case 'lowered-changed':
      return `! ${p}: level ${action.detail} keeps no native files, but this one changed here; kept. Delete it to let it go`;
    case 'unreadable-file':
      return `? ${p}: does not read as ${nounOfPath(action.path)} (${action.detail}); kept, never written over`;
    case 'not-sent':
      return `? ${p}: not sent: ${action.detail}; kept, never written over`;
    case 'not-deleted':
      return `? ${p}: not deleted: ${action.detail}; put it back, or delete the document in LiveDoc`;
    // A kind changed whole (files-print-and-sync.md "Repository sync"): one side is kept whole.
    case 'conflict':
      return `! ${p}: changed here and in LiveDoc; nothing sent or written. Keep one whole: livedoc sync --take file ${p}, or --take livedoc ${p}`;
    default:
      return `! ${p}: not moved, ${lc.pathOf(action.detail!)} is already there and livedoc did not write it; kept. Move or rename that file, then livedoc sync`;
  }
}

// Changes in LiveDoc a written file does not hold (a PDF the command line could not bake): said on its line.
const lacking = (lacks: number | undefined): string[] =>
  lacks ? [`${plural(lacks, 'change')} in LiveDoc not in this file`] : [];

function nativeWriteLine(
  action: Extract<SyncAction, { kind: 'native-write' }>,
  lc: LineContext,
): string {
  const head = `${lc.pathOf(action.path)}  ${quoted(action.name)}`;
  const { from, to } = action.rev;
  if (action.reason === 'new')
    return [`+ ${head} · rev ${to}`, ...lacking(action.lacks)].join(' · ');
  if (action.reason === 'restored')
    return [
      `+ ${head} · written again: changed in LiveDoc since · rev ${from}→${to}`,
      ...lacking(action.lacks),
    ].join(' · ');
  const taken = action.reason === 'take' ? [`LiveDoc's version over the file`] : [];
  const moved = action.from === null ? [] : [`from ${lc.pathOf(action.from)}`];
  const revs = from === to ? [] : [`rev ${from}→${to}`];
  return [`~ ${head}`, ...taken, ...moved, ...revs, ...lacking(action.lacks)].join(' · ');
}

// A changed file sent back whole (native-files.md "A text document").
function nativeSendLine(
  action: Extract<SyncAction, { kind: 'native-send' }>,
  lc: LineContext,
): string {
  const head = `~ ${lc.pathOf(action.path)}  ${quoted(action.name)}`;
  if (lc.dryRun) return `${head} · would be sent from the file`;
  const moved = action.from === action.path ? [] : [`from ${lc.pathOf(action.from)}`];
  // Drawn once acted, and the act says what became of the tab's threads.
  const { resolved, removed, repliesRemoved, conflicts } = action.threads!;
  const line = [
    head,
    'from the file',
    ...moved,
    ...(removed > 0 ? [`${plural(removed, 'comment thread')} removed`] : []),
    `rev ${action.rev.from}→${action.rev.to}`,
  ].join(' · ');
  const p = lc.pathOf(action.from);
  return [
    line,
    ...notedLines(p, conflicts),
    ...threadsResolvedLine(p, resolved),
    ...repliesRemovedLines(p, repliesRemoved),
  ].join('\n');
}

// Threads the file removed, resolved in LiveDoc and never deleted by a sync (native-files.md "A thread the file removed").
const threadsResolvedLine = (p: string, n: number): string[] =>
  n > 0
    ? [
        `? ${p}: ${plural(n, 'comment thread')} the file removed ${n === 1 ? 'is' : 'are'} resolved in LiveDoc, not deleted`,
      ]
    : [];

// Replies the file removed one by one: its edit, taken, each named (native-files.md "A reply the file removed").
const repliesRemovedLines = (p: string, replies: readonly { author: string; words: string }[]) =>
  replies.map(
    ({ author, words }) => `? ${p}: removed a reply by ${author}, as the file did: "${words}"`,
  );

// Each stretch both changed, kept as LiveDoc's with the file's noted on it (a spreadsheet's cell: native-files.md
// "A spreadsheet", "Cells").
const notedLines = (p: string, conflicts: readonly MergeConflict[]): string[] =>
  conflicts.map(({ at, kind }) =>
    kind === 'formatting'
      ? `? ${p}: ${at} formatted here and in LiveDoc; LiveDoc's formatting kept, the file's noted on it`
      : kind === 'cell'
        ? `? ${p}: ${at} changed here and in LiveDoc; LiveDoc's kept, the file's noted on it`
        : `? ${p}: ${at} changed here and in LiveDoc; LiveDoc's ${kind} kept, the file's noted on it`,
  );

// A file changed here and in LiveDoc, merged by its text (native-files.md "A text document", both moved): each
// conflict noted, and the file rewritten, or kept with each change not applied listed under it.
function nativeMergeLine(
  action: Extract<SyncAction, { kind: 'native-merge' }>,
  lc: LineContext,
): string {
  const p = lc.pathOf(action.from);
  const head = `~ ${lc.pathOf(action.path)}  ${quoted(action.name)}`;
  if (lc.dryRun || !action.merged) return `${head} · would be merged from the file`;
  const { conflicts, unapplied, written, threadsResolved, repliesRemoved } = action.merged;
  const noted = [
    ...notedLines(p, conflicts),
    ...threadsResolvedLine(p, threadsResolved),
    ...repliesRemovedLines(p, repliesRemoved),
  ];
  if (written) {
    const moved = action.from === action.path ? [] : [`from ${p}`];
    const line = [
      head,
      'merged from the file',
      ...moved,
      `rev ${action.rev.from}→${action.rev.to}`,
    ];
    return [line.join(' · '), ...noted].join('\n');
  }
  const kept = `! ${p}: merged ${mergesOf(action.adapter)}; ${plural(unapplied.length, 'change')} not applied, the file kept. Keep one whole: livedoc sync --take file ${p}, or --take livedoc ${p}`;
  const items = unapplied.map((u) => `    ${u.kind}${u.at === undefined ? '' : ` · ${u.at}`}`);
  return [kept, ...items, ...noted].join('\n');
}

const REMOVED_BECAUSE = {
  trashed: 'in the Trash',
  outside: 'outside the link',
} as const;

function refuseLine(action: Extract<SyncAction, { kind: 'refuse' }>, lc: LineContext): string {
  if (action.native) return nativeRefuseLine(action, lc);
  const p = lc.pathOf(action.path);
  const send = `livedoc push ${p}`;
  switch (action.reason) {
    case 'ahead':
      return `! ${p}: changed here; send it: ${send}`;
    case 'diverged':
      return `! ${p}: changed here and in LiveDoc; send it: ${send}`;
    case 'gone-changed':
      return `! ${p}: gone from the link, but changed here and not sent; kept. Send it: ${send}, or delete it`;
    case 'lowered-changed':
      return `! ${p}: level ${action.detail} keeps no mirror files, but this one changed here and is not sent; kept. Send it: ${send}, or delete it`;
    case 'conflicted':
      return `! ${p}: holds git conflict markers. Keep one side: git checkout --ours ${p} (or --theirs), then livedoc sync`;
    case 'invalid':
      return `! ${p}: ${action.detail}`;
    case 'foreign-host':
      return `! ${p}: synced from ${action.detail}, not this link's ${lc.linkHost}`;
    case 'duplicate':
      return `! ${p}: names the same document as ${lc.pathOf(action.detail!)}`;
    // occupied: the native-only reasons never reach a mirror file.
    default:
      return `! ${p}: not moved, ${lc.pathOf(action.detail!)} is already there and livedoc did not write it; kept. Move or rename that file, then livedoc sync --relocate`;
  }
}

export function actionLine(action: SyncAction, lc: LineContext): string | null {
  switch (action.kind) {
    case 'none':
      return null;
    case 'write':
      return writeLine(action, lc);
    case 'remove':
      return `- ${action.path === null ? '' : `${lc.pathOf(action.path)}  `}${quoted(action.name)} · ${
        action.reason === 'trashed' ? 'in the Trash' : 'outside the link'
      }`;
    case 'lower':
      return `- ${lc.pathOf(action.path)}  ${quoted(action.name)} · ${action.superseded ? 'now written as its native file' : `level ${lc.level} keeps no mirror files`}`;
    case 'relocate':
      return lc.relocate
        ? `» ${lc.pathOf(action.path)} → ${lc.pathOf(action.to)}`
        : `» ${lc.pathOf(action.path)} would move to ${lc.pathOf(action.to)}: livedoc sync --relocate`;
    case 'native-write':
      return nativeWriteLine(action, lc);
    case 'native-send':
      return nativeSendLine(action, lc);
    case 'native-merge':
      return nativeMergeLine(action, lc);
    case 'native-rebuild':
    case 'native-none':
      return null;
    case 'adopt':
      return adoptLine(action, lc);
    case 'native-move':
      return moveLine(action, lc);
    case 'native-trash':
      return lc.dryRun
        ? `- ${lc.pathOf(action.path)}  ${quoted(action.name)} · would be deleted here, to the Trash for ${TRASH_RETENTION_DAYS} days`
        : `- ${lc.pathOf(action.path)}  ${quoted(action.name)} · deleted here, in the Trash for ${TRASH_RETENTION_DAYS} days · restore: livedoc document restore ${action.documentId}`;
    case 'folder-remove':
      return folderRemoveLine(action, lc);
    case 'not-moved':
      return notMovedLine(action, lc);
    case 'not-adopted':
      return notAdoptedLine(action, lc);
    case 'native-remove': {
      const why =
        action.reason === 'lowered'
          ? `level ${lc.level} keeps no native files`
          : REMOVED_BECAUSE[action.reason];
      return `- ${action.path === null ? '' : `${lc.pathOf(action.path)}  `}${quoted(action.name)} · ${why}`;
    }
    case 'report':
      if (action.reason === 'move-ambiguous') return ambiguousLine(action, lc);
      if (action.reason === 'take-unused')
        return `? ${lc.pathOf(action.path!)}: nothing to take; the file is not changed here`;
      if (action.reason === 'deleted') return deletedLine(action, lc);
      if (action.reason === 'halted')
        return `! ${lc.pathOf('.')} is missing its files: nothing was deleted. Put them back, or delete the documents in LiveDoc`;
      return action.reason === 'unreadable'
        ? `? ${action.path === null ? action.documentId : lc.pathOf(action.path)}: no document this account can open; left as it is`
        : `? ${lc.pathOf(action.path!)}: a document written by hand; this version of livedoc does not create it`;
    case 'transient':
      return `! ${quoted(action.name)}: ${action.failure}; files kept`;
    case 'refuse':
      return refuseLine(action, lc);
    case 'held': {
      const p = lc.pathOf(action.path);
      if (action.broken === 'name')
        return `! ${quoted(action.name)}: not synced, it can’t be a file name: ${action.message}`;
      if (action.broken === 'folder')
        return `! ${quoted(action.name)}: not synced, its folder ${quoted(action.path)} can’t be a directory: ${action.message}`;
      if (action.broken === 'collides')
        return `! ${quoted(action.name)}: not synced, ${lc.pathOf(action.message!)} already holds a document of that name; rename one`;
      return action.broken === 'conflicted'
        ? `! ${quoted(action.name)}: not written while ${p} holds git conflict markers. Keep one side: git checkout --ours ${p} (or --theirs), then livedoc sync`
        : `! ${quoted(action.name)}: not written while ${p} is invalid (${action.message}); fix or delete it, then livedoc sync`;
    }
  }
}

// A file moved in the repository, or a move held back (native-files.md "Renames and moves"), final copy.
function moveLine(action: Extract<SyncAction, { kind: 'native-move' }>, lc: LineContext): string {
  const head = `~ ${lc.pathOf(action.path)}  ${quoted(action.name)}`;
  if (action.kept)
    return `${head} · from ${lc.pathOf(action.from)} · renamed here and in LiveDoc; LiveDoc's name kept`;
  const { from, to } = action.rev;
  const moved = `${lc.dryRun ? 'would move' : 'moved'} here from ${lc.pathOf(action.was)}`;
  // A file changed as it moved: its fold-back says the revisions, on its own line.
  const revs = from === to || action.then ? [] : [`rev ${from}→${to}`];
  const edited = lc.dryRun && action.hash !== action.recordHash ? ['changed here too'] : [];
  return [head, moved, ...revs, ...edited].join(' · ');
}

function notMovedLine(action: Extract<SyncAction, { kind: 'not-moved' }>, lc: LineContext): string {
  const fix =
    action.why === 'collides'
      ? `${lc.pathOf(action.detail!)} already holds a document of that name; rename one`
      : action.why === 'uncovered'
        ? 'the link covers no folder this account can read'
        : action.detail!;
  return `? ${lc.pathOf(action.path)}: not moved here from ${lc.pathOf(action.was)}: ${fix}; nothing changed`;
}

// A file deleted here that the pass does not act on (native-files.md "Deletes"): where a delete acts, or a narrowed
// pass that leaves it to a whole one.
function deletedLine(action: Extract<SyncAction, { kind: 'report' }>, lc: LineContext): string {
  const p = lc.pathOf(action.path!);
  const back = 'Put it back, or delete the document in LiveDoc';
  const { gate } = action;
  if (gate === undefined) return `? ${p}: deleted here; judged at the next whole sync`;
  if (gate.why === 'branch')
    return `? ${p}: deleted on git branch ${gate.branch}; a delete reaches LiveDoc from ${gate.main} only. ${back}`;
  if (gate.why === 'detached')
    return `? ${p}: deleted here while HEAD is detached; a delete reaches LiveDoc from the main git branch only. ${back}`;
  return `? ${p}: deleted here; set [git] branch in livedoc.toml: this clone does not know the default branch`;
}

// Files a missing one could have moved to, none of them taken (native-files.md "Renames and moves").
function ambiguousLine(action: Extract<SyncAction, { kind: 'report' }>, lc: LineContext): string {
  const files = action.files!.map(lc.pathOf).join(', ');
  const alike = action.shared
    ? `${files} is alike enough to more than one missing file`
    : `${files} are each alike enough`;
  return `? ${lc.pathOf(action.path!)}: not read as a move: ${alike}; judged as a delete and new documents`;
}

// A folder its documents all left (native-files.md "Deletes"), or one that stayed.
function folderRemoveLine(
  action: Extract<SyncAction, { kind: 'folder-remove' }>,
  lc: LineContext,
): string | null {
  if (action.skipped) return null;
  const p = `${lc.pathOf(action.path)}/`;
  if (action.refused !== undefined) return `? ${p}: folder not deleted: ${action.refused}`;
  if (action.failure !== undefined) return `! ${p}: ${action.failure}; folder kept`;
  return `- ${p}  folder ${quoted(action.name)} · ${lc.dryRun ? 'would go: ' : ''}its documents deleted here`;
}

// A file adopted, or one that is not (native-files.md "Adopting files"), final copy.
function adoptLine(action: Extract<SyncAction, { kind: 'adopt' }>, lc: LineContext): string {
  const moved = action.to === action.path ? '' : ` → ${lc.pathOf(action.to)}`;
  const noun = NATIVE_ADAPTERS.find((a) => a.kind === action.adapter)!.noun;
  return `+ ${lc.pathOf(action.path)}${moved}  ${quoted(action.name)} · ${lc.dryRun ? 'would be adopted' : 'adopted'} as ${noun}`;
}

function notAdoptedLine(
  action: Extract<SyncAction, { kind: 'not-adopted' }>,
  lc: LineContext,
): string {
  const p = action.path === null ? '' : lc.pathOf(action.path);
  switch (action.why) {
    case 'link':
      return `? ${p}: a symbolic link, never followed; not adopted`;
    case 'size':
      return `? ${p}: over ${FILE_TAB_MAX_BYTES / 1_000_000} MB; not adopted`;
    case 'lfs':
      return `? ${p}: a Git LFS pointer; not adopted`;
    case 'folder':
      return `? ${p}/: can’t be a folder: ${action.detail}; nothing in it is adopted`;
    case 'name':
      return `? ${p}: can’t be a document name: ${action.detail}; not adopted`;
    case 'collides':
      return `? ${p}: not adopted, ${lc.pathOf(action.detail!)} already holds a document of that name; rename one`;
    case 'refused':
      return `? ${p}: not adopted: ${action.detail}`;
    case 'failed':
      return `! ${p}: not adopted: ${action.detail}; files kept`;
    case 'changed':
      return `? ${p}: changed while the sync read it; not adopted, judged again at the next sync`;
    case 'pending':
      return `? ${plural(action.count, 'file')} not adopted: pages and file documents are not adopted by this version`;
    case 'uncovered':
      return `? ${plural(action.count, 'file')} not adopted: the link covers no folder this account can read`;
  }
}

// The once-only moves of mirror files out of slugged directories (repository-link.md "The mirror file").
export const movedLine = (count: number, dryRun: boolean) =>
  `» ${dryRun ? 'would move' : 'moved'} ${plural(count, 'mirror file')} to folder-named directories`;

export function totalsLine(totals: Totals): string {
  const shown = [
    [totals.inStep, 'in step'],
    [totals.written, 'written'],
    [totals.removed, 'removed'],
    [totals.refused, 'refused'],
    [totals.unreadable, 'unreadable'],
  ] as const;
  const kept = shown.filter(([n]) => n > 0);
  return kept.length === 0 ? 'nothing to do' : kept.map(([n, what]) => `${n} ${what}`).join(' · ');
}
