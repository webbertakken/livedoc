// One sync pass (docs/specs/027-repositories/repository-link.md): the lock, the local
// sync state, coverage, the scan, the api's answers, the plan, then the acts in their order (relocations, writes,
// removals), INDEX.md and the report. A failure of one document never stops the others; a failure of the lock, the
// coverage read or the credential stops the pass before anything is written. `--dry-run` takes no lock and writes
// nothing, the local sync state included (RL13).

import { posix } from 'node:path';
import type { VerbContext } from '@livedoc/agent-verbs';
import { DOCUMENT_ENVELOPE_KIND, DOCUMENT_SCHEMA_VERSION } from '@livedoc/document';
import { readDocumentSnapshot } from '../commands/snapshot';
import type { CliIo } from '../io';
import { EXIT, type ExitCode } from '../output/exit-codes';
import { INDEX_FILE_NAME } from './constants';
import type { Coverage } from './coverage';
import { indexEntriesOf, type MirrorHeld } from './index-entries';
import { indexFileText } from './index-file';
import type { LinkFile } from './link-file';
import { acquireLinkLock } from './lock';
import {
  linkStateDir,
  prepareLinkStateDir,
  saveReport,
  writeLinkState,
  type LinkState,
} from './local-state';
import { mirrorFileText, type MirrorFile } from './mirror-file';
import { outlinePathOf } from './mirror-paths';
import type { ScannedFile } from './mirror-scan';
import { GENERATED_LINE_START, mirrorTree, type MirrorTree } from './mirror-tree';
import { outlineFileText } from './outline-file';
import { readRemoteFacts, remoteTabsOf, type RemoteFact } from './remote';
import { totalsLine } from './sync-lines';
import { exitOf, linesOf } from './sync-outcome';
import type { PlanInput, SyncAction } from './sync-plan';
import { surveyLink } from './sync-survey';
import { transientOfRead } from './read-failure';
import { recordTree } from './sync-records';
import {
  nativeRebuildAct,
  nativeRemoveAct,
  nativeSendAct,
  nativeWriteAct,
  type NativeActing,
  nativeMergeAct,
} from './native/native-acts';
import { nativeBases } from './native/native-bases';
import { sha256 } from '../sync/pull-file';
import { adoptAct } from './native/adopt-acts';
import { moveAct } from './native/move-acts';
import { folderRemoveAct, trashAct } from './native/delete-acts';

type PassOptions = {
  io: CliIo;
  // Its log prints `[sync] …`.
  ctx: VerbContext;
  link: LinkFile;
  // The link's host, or the profile's.
  host: string;
  dryRun: boolean;
  relocate: boolean;
  command: string;
  // A pass narrowed by `--watch`: the coverage it holds, and the documents and files to act on.
  coverage?: Coverage;
  scope?: PlanInput['scope'];
  // `--take file|livedoc <path>`, by path relative to the link's dir.
  takes?: ReadonlyMap<string, 'file' | 'livedoc'>;
  // A hook's budget (repository-link.md "The hooks"): past it once LiveDoc is read, the pass acts on nothing.
  budgetMs?: number;
};

export type PassResult = {
  lines: string[];
  exit: ExitCode;
  coverage: Coverage;
  // Each absolute path written (the SHA-256 of its bytes) or removed (null), for `--watch` (RL23).
  touched: Map<string, string | null>;
  // Each mirror file's path (relative to the mirror directory) and the document it holds.
  mirrors: Map<string, string>;
  // The budget ran out before the pass acted: nothing was written.
  overBudget?: true;
};

const revsOf = (pulled: MirrorFile['livedocSync']['tabs']) =>
  Object.fromEntries(Object.entries(pulled).map(([id, t]) => [id, t.rev]));

const outlineOf = (file: MirrorFile) =>
  outlineFileText(
    file.document,
    file.document.tabs.map((tab) => ({ tab, rev: file.livedocSync.tabs[tab.id]!.rev })),
    file.livedocSync.host,
  );

export async function runSyncPass(options: PassOptions): Promise<PassResult> {
  const { io, ctx, link, dryRun } = options;
  const stateDir = await linkStateDir(io, link);
  // The state directory is made private (0700) before the lock's O_EXCL create, which would otherwise make it with
  // the default mode first, readable by every account on the machine.
  if (!dryRun) await prepareLinkStateDir(io, stateDir);
  const lock = dryRun
    ? null
    : await acquireLinkLock(io, stateDir, link.path, options.command, ctx.log);
  try {
    return await pass(options, stateDir);
  } finally {
    await lock?.release();
  }
}

// What the pass acts with: the tree, the state it records, and what each document's file holds afterwards.
type Acting = {
  options: PassOptions;
  tree: MirrorTree;
  state: LinkState;
  scan: readonly ScannedFile[];
  remote: ReadonlyMap<string, RemoteFact>;
  mirrors: Map<string, MirrorHeld>;
  // Where a relocation moved a document's files.
  moved: Map<string, string>;
  // The SHA-256 of each scanned file's bytes, by its path at scan time: the file the plan judged.
  scanned: ReadonlyMap<string, string | undefined>;
  // A path relative to the mirror directory, as the working directory reaches it.
  pathOf: (rel: string) => string;
  now: number;
  native: NativeActing;
  // Native documents' tabs their mirror file leaves out.
  mirrorExcludes: ReadonlyMap<string, ReadonlySet<string>>;
};

// Whether the file at `now` still holds the bytes the scan read at `scanned` (absent then: absent now). The plan
// judged the scan; an edit saved while the pass ran is the person's, and is never written over or removed.
async function unchangedSinceScan(acting: Acting, scanned: string, now: string) {
  const expected = acting.scanned.get(scanned) ?? null;
  const text = await acting.tree.read(now);
  return (text === null ? null : await sha256(text)) === expected;
}

const changedHere = (
  acting: Acting,
  action: { documentId: string },
  path: string,
  reason: 'diverged' | 'gone-changed' | 'lowered-changed',
): SyncAction => {
  acting.options.ctx.log(`changed-during-pass ${action.documentId}`);
  return {
    kind: 'refuse',
    documentId: action.documentId,
    path,
    reason,
    detail: reason === 'lowered-changed' ? acting.options.link.mirror.level : null,
  };
};

const record = (acting: Acting, id: string, name: string, revs: Record<string, number>) => {
  acting.state.documents[id] = {
    name,
    tabs: Object.fromEntries(
      Object.entries(revs).map(([t, rev]) => [t, { rev, syncedAt: acting.now }]),
    ),
  };
};

async function relocateAct(
  acting: Acting,
  action: Extract<SyncAction, { kind: 'relocate' }>,
): Promise<SyncAction> {
  const { ctx } = acting.options;
  try {
    const how = await acting.tree.move(action.path, action.to);
    if (typeof how === 'object') {
      // A file this mirror did not write is at the target (E16a): kept, and nothing of this document moves.
      ctx.log(`relocate ${action.documentId} occupied`);
      return {
        kind: 'refuse',
        documentId: action.documentId,
        path: action.path,
        reason: 'occupied',
        detail: how.occupied,
      };
    }
    ctx.log(`relocate ${action.documentId} moved ${how}`);
    acting.moved.set(action.documentId, action.to);
    return action;
  } catch (err) {
    // Neither git nor a rename could move it (E17): nothing else moves for that document.
    ctx.log(`relocate ${action.documentId} failed`);
    return {
      kind: 'transient',
      documentId: action.documentId,
      name: action.name,
      failure: `could not move ${acting.pathOf(action.path)} to ${acting.pathOf(action.to)} (${(err as Error).message})`,
      exit: EXIT.failure,
      reason: 'move',
    };
  }
}

async function writeAct(
  acting: Acting,
  action: Extract<SyncAction, { kind: 'write' }>,
): Promise<SyncAction> {
  const { ctx, host, link } = acting.options;
  if (link.mirror.level !== 'files') {
    record(
      acting,
      action.documentId,
      action.name,
      Object.fromEntries(action.tabs.map((t) => [t.id, t.to])),
    );
    return action;
  }
  let file: MirrorFile;
  try {
    const snapshot = await readDocumentSnapshot(ctx, action.documentId);
    // A native document's mirror file holds its other tabs (native-files.md "What a link writes").
    const excluded = acting.mirrorExcludes.get(action.documentId) ?? new Set<string>();
    const pulled = { ...snapshot.pulled };
    for (const id of excluded) delete pulled[id];
    file = {
      kind: DOCUMENT_ENVELOPE_KIND,
      schemaVersion: DOCUMENT_SCHEMA_VERSION,
      document: { ...snapshot.document, tabs: snapshot.tabs.filter((t) => !excluded.has(t.id)) },
      livedocSync: { host, tabs: pulled },
    };
  } catch (err) {
    return transientOfRead(ctx, host, action, err);
  }
  // At `files` the plan always names a path: the scanned file's, or the one a new document takes.
  const path = acting.moved.get(action.documentId) ?? action.path!;
  if (!(await unchangedSinceScan(acting, action.path!, path)))
    return changedHere(acting, action, path, 'diverged');
  await acting.tree.write(path, mirrorFileText(file));
  if (!(await acting.tree.writeGenerated(outlinePathOf(path), outlineOf(file))))
    ctx.log(`kept ${outlinePathOf(path)}: not generated`);
  const revs = revsOf(file.livedocSync.tabs);
  for (const tab of file.document.tabs)
    ctx.log(`wrote ${action.documentId} ${tab.id} rev ${revs[tab.id]}`);
  acting.mirrors.set(action.documentId, { path, tabs: file.document.tabs, revs });
  record(acting, action.documentId, file.document.name, revs);
  // The line names the revisions the reads found (E14).
  const before = new Map(action.tabs.map((t) => [t.id, t.from]));
  return {
    ...action,
    name: file.document.name,
    path,
    tabs: file.document.tabs.map((t) => ({
      id: t.id,
      name: t.name,
      from: before.get(t.id) ?? null,
      to: revs[t.id]!,
    })),
  };
}

async function inStepAct(acting: Acting, action: Extract<SyncAction, { kind: 'none' }>) {
  const tracked = acting.scan.find(
    (s): s is Extract<ScannedFile, { class: 'tracked' }> =>
      s.class === 'tracked' && s.file.document.id === action.documentId,
  );
  if (acting.options.link.mirror.level === 'files' && tracked) {
    const path = acting.moved.get(action.documentId) ?? tracked.path;
    // Rewritten only when missing, so CLIs of different versions never rewrite each other's outlines (RL12).
    if ((await acting.tree.read(outlinePathOf(path))) === null)
      await acting.tree.writeGenerated(outlinePathOf(path), outlineOf(tracked.file));
    const revs = revsOf(tracked.file.livedocSync.tabs);
    acting.mirrors.set(action.documentId, { path, tabs: tracked.file.document.tabs, revs });
    record(acting, action.documentId, action.name, revs);
    return;
  }
  const fact = acting.remote.get(action.documentId) as Extract<RemoteFact, { kind: 'readable' }>;
  record(
    acting,
    action.documentId,
    action.name,
    Object.fromEntries(remoteTabsOf(fact.overview).map((t) => [t.tab.id, t.rev!])),
  );
}

async function removeAct(
  acting: Acting,
  action: Extract<SyncAction, { kind: 'remove' | 'lower' }>,
): Promise<SyncAction> {
  const { ctx } = acting.options;
  // A mirror file goes for its native file only once that is written (native-files.md "What a link writes").
  if (action.kind === 'lower' && action.superseded && !acting.native.held.has(action.documentId)) {
    ctx.log(`superseded-kept ${action.documentId}`);
    return { kind: 'none', documentId: action.documentId, name: action.name, path: action.path };
  }
  if (action.path && !(await unchangedSinceScan(acting, action.path, action.path)))
    return changedHere(
      acting,
      action,
      action.path,
      action.kind === 'remove' ? 'gone-changed' : 'lowered-changed',
    );
  ctx.log(
    action.kind === 'remove'
      ? `gone ${action.documentId} ${action.reason}`
      : `lowered ${action.documentId}`,
  );
  if (action.path) {
    await acting.tree.remove(action.path, false);
    await acting.tree.remove(outlinePathOf(action.path), true);
  }
  if (action.kind === 'remove') delete acting.state.documents[action.documentId];
  return action;
}

// The acts in their order, each action's outcome in its place: relocations, then writes, then removals.
async function act(acting: Acting, actions: readonly SyncAction[]): Promise<SyncAction[]> {
  const outcome = [...actions];
  const { relocate } = acting.options;
  for (const [i, a] of actions.entries())
    if (a.kind === 'relocate') {
      if (relocate || a.automatic) outcome[i] = await relocateAct(acting, a);
      else acting.options.ctx.log(`relocate ${a.documentId} pending`);
    }
  // A document whose files could not move writes nothing either.
  const stuck = new Set(outcome.flatMap((a) => (a.kind === 'transient' ? [a.documentId] : [])));
  for (const [i, a] of actions.entries()) {
    if (a.kind === 'write' && !stuck.has(a.documentId)) outcome[i] = await writeAct(acting, a);
    if (a.kind === 'none') await inStepAct(acting, a);
  }
  const { native } = acting;
  for (const [i, a] of actions.entries()) {
    if (a.kind === 'native-write') outcome[i] = await nativeWriteAct(native, a);
    if (a.kind === 'native-rebuild')
      outcome[i] = await nativeRebuildAct(native, a, acting.options.link.mirror.dir);
    if (a.kind === 'native-send')
      outcome[i] = await nativeSendAct(native, a, acting.options.link.mirror.dir);
    if (a.kind === 'native-merge')
      outcome[i] = await nativeMergeAct(native, a, acting.options.link.mirror.dir);
    if (a.kind === 'native-none') {
      // A file that matches its record is kept as a base (native-files.md "A text document", The base).
      // Its survey hash is its record's: that is what made it in step.
      const hash = native.hashes.get(a.path)!;
      await native.bases.keep(a, hash, () => acting.tree.readBytes(a.path));
      native.held.set(a.documentId, a.path);
      record(acting, a.documentId, a.name, { [a.tabId]: a.rev });
    }
    if (a.kind === 'native-remove')
      outcome[i] = await nativeRemoveAct(native, a, acting.options.link.mirror.level);
  }
  const adopting = { native, link: acting.options.link, made: new Map<string, string>() };
  // Moves before adoption: a file a move takes is no new document, and both make folders once.
  for (const [i, a] of actions.entries())
    if (a.kind === 'native-move') outcome[i] = await moveAct(adopting, a);
  // Deletes made here, then the folders they empty, each once all of its documents went.
  for (const [i, a] of actions.entries())
    if (a.kind === 'native-trash') outcome[i] = await trashAct(native, a);
  const trashed = new Set(
    outcome.flatMap((a, i) =>
      a.kind === 'native-trash' && actions[i]!.kind === 'native-trash' ? [a.documentId] : [],
    ),
  );
  for (const [i, a] of actions.entries())
    if (a.kind === 'folder-remove') outcome[i] = await folderRemoveAct(native, a, trashed);
  for (const [i, a] of actions.entries())
    if (a.kind === 'adopt') outcome[i] = await adoptAct(adopting, a);
  for (const [i, a] of actions.entries())
    if (a.kind === 'remove' || a.kind === 'lower') outcome[i] = await removeAct(acting, a);
  return outcome;
}

// A dry run's actions as a real pass would report them: with --relocate, a document writes at the path it moves to.
function dryRunOf(actions: readonly SyncAction[], relocate: boolean): SyncAction[] {
  const to = new Map(
    actions.flatMap((a) =>
      a.kind === 'relocate' && (relocate || a.automatic) ? [[a.documentId, a.to] as const] : [],
    ),
  );
  return actions.map((a) =>
    a.kind === 'write' && to.has(a.documentId) ? { ...a, path: to.get(a.documentId)! } : a,
  );
}

// The path each written or in-step document's mirror file would hold after a dry run's pass.
function plannedPaths(
  actions: readonly SyncAction[],
  scan: readonly ScannedFile[],
  relocate: boolean,
): Map<string, string> {
  const planned = new Map<string, string>();
  for (const a of actions) {
    if (a.kind === 'write') planned.set(a.documentId, a.path!);
    if (a.kind === 'relocate' && (relocate || a.automatic)) planned.set(a.documentId, a.to);
  }
  for (const a of actions)
    if (a.kind === 'none' && !planned.has(a.documentId)) {
      const file = scan.find((s) => s.class === 'tracked' && s.file.document.id === a.documentId)!;
      planned.set(a.documentId, file.path);
    }
  return planned;
}

// The path each native document's file would hold after a dry run's pass.
const plannedNatives = (actions: readonly SyncAction[]) =>
  new Map(
    actions.flatMap((a) =>
      a.kind === 'native-write' ||
      a.kind === 'native-rebuild' ||
      a.kind === 'native-none' ||
      a.kind === 'native-send' ||
      a.kind === 'native-merge' ||
      a.kind === 'native-move'
        ? [[a.documentId, a.path] as const]
        : [],
    ),
  );

async function pass(options: PassOptions, stateDir: string): Promise<PassResult> {
  const { io, ctx, link, host, dryRun } = options;
  const started = io.now();
  const { level } = link.mirror;
  const tree = mirrorTree(io, link);
  const pathOf = (rel: string) => posix.relative(io.cwd, tree.abs(rel));
  const { state, coverage, scan, remote, plan, native, mirrorExcludes } = await surveyLink({
    ...options,
    stateDir,
  });
  if (options.budgetMs !== undefined && io.now() - started > options.budgetMs) {
    ctx.log(`over-budget ${io.now() - started} ms`);
    return {
      lines: [],
      exit: EXIT.done,
      coverage,
      touched: tree.touched,
      mirrors: new Map(),
      overBudget: true,
    };
  }

  const acting: Acting = {
    options,
    tree,
    state,
    scan,
    remote,
    mirrors: new Map(),
    moved: new Map(),
    scanned: new Map(scan.map((s) => [s.path, s.bytes])),
    pathOf,
    now: io.now(),
    mirrorExcludes,
    native: {
      ctx,
      host,
      tree,
      records: recordTree(io, link),
      hashes: native.hashes,
      remember: (id, name, revs) => record(acting, id, name, revs),
      forget: (id) => delete acting.state.documents[id],
      held: new Map(),
      bases: nativeBases(io, stateDir, tree.abs('.')),
    },
  };
  const outcome = dryRun
    ? dryRunOf(plan.actions, options.relocate)
    : await act(acting, plan.actions);
  // A file sent back moved its tab on: INDEX.md reads that document as it stands now.
  const sent = outcome.flatMap((a) =>
    (a.kind === 'native-send' || a.kind === 'native-merge') && !dryRun ? [a.documentId] : [],
  );
  const current =
    sent.length === 0
      ? remote
      : new Map([...remote, ...(await readRemoteFacts(ctx, host, sent, new Set()))]);
  const { lines, totals } = linesOf(outcome, options, pathOf);
  const exit = Math.max(EXIT.done, ...outcome.map(exitOf)) as ExitCode;

  // INDEX.md: at `index` and `files` rewritten when its bytes differ; at `none` a generated one is removed (RL42).
  const previous = await tree.read(INDEX_FILE_NAME);
  // A directory gone whole (native-files.md "Deletes"): nothing is written, INDEX.md included, and no totals.
  const halted = plan.actions.some((a) => a.kind === 'report' && a.reason === 'halted');
  if (halted) ctx.log('halted missing-files');
  else if (level === 'none') {
    if (previous?.startsWith(GENERATED_LINE_START)) {
      lines.push(`- ${pathOf(INDEX_FILE_NAME)}`);
      if (!dryRun) await tree.remove(INDEX_FILE_NAME, true);
    }
  } else {
    // A written document's state outlives a failed read only as the failure: its previous section stays.
    const states = new Map(plan.states);
    for (const a of outcome) {
      if (a.kind === 'transient') states.set(a.documentId, 'transient');
      // A file sent back and rewritten is in step with its tab now.
      if (a.kind === 'native-send' && !dryRun) states.set(a.documentId, 'in-step');
      if (a.kind === 'native-merge' && a.merged?.written) states.set(a.documentId, 'in-step');
      // A file moved here follows its document now (its name and folder read at the next pass).
      if (a.kind === 'native-move') states.set(a.documentId, 'in-step');
      // A document deleted here leaves INDEX.md with its file.
      if (a.kind === 'native-trash' && !dryRun) states.set(a.documentId, 'gone');
    }
    const text = indexFileText({
      linkFile: posix.relative(tree.abs('.'), link.path),
      host,
      level,
      previous,
      entries: indexEntriesOf({
        level,
        coverage,
        states,
        remote: current,
        mirrors: acting.mirrors,
        planned:
          dryRun && level === 'files' ? plannedPaths(outcome, scan, options.relocate) : new Map(),
        natives: dryRun ? plannedNatives(outcome) : acting.native.held,
        names: new Map(plan.names),
      }),
    });
    // An INDEX.md a person wrote is theirs: never rewritten (writeGenerated), and not reported as changed.
    const ours = previous === null || previous.startsWith(GENERATED_LINE_START);
    if (!ours) ctx.log(`kept ${INDEX_FILE_NAME}: not generated`);
    else if (text !== previous) {
      lines.push(`~ ${pathOf(INDEX_FILE_NAME)}`);
      if (!dryRun) await tree.writeGenerated(INDEX_FILE_NAME, text);
    }
  }
  if (!halted) lines.push(totalsLine(totals));
  if (dryRun) lines.push('dry run: nothing written');
  else {
    await writeLinkState(io, stateDir, state);
    await saveReport(io, stateDir, {
      startedAt: started,
      finishedAt: io.now(),
      command: options.command,
      lines,
      exit,
    });
  }
  ctx.log(`pass ${plan.actions.length} actions exit ${exit} ${io.now() - started} ms`);
  const mirrors = new Map([
    ...[...acting.mirrors].map(([id, held]) => [held.path, id] as const),
    ...[...acting.native.held].map(([id, path]) => [path, id] as const),
  ]);
  return { lines, exit, coverage, touched: tree.touched, mirrors };
}
