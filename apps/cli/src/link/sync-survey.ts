// Steps 2 to 6 of a pass (docs/specs/027-repositories/repository-link.md): the local
// sync state, coverage, the scan, the api's answers and the plan, read and written nothing. `sync` acts on it;
// `link status` prints it.

import type { VerbContext } from '@livedoc/agent-verbs';
import type { CliIo } from '../io';
import { readCoverage, type Coverage } from './coverage';
import type { LinkFile } from './link-file';
import { linkIdOf, readLinkState, type LinkState } from './local-state';
import { scanMirrorDir, type ScannedFile } from './mirror-scan';
import { readRemoteFacts, type RemoteFact } from './remote';
import { mirrorTree } from './mirror-tree';
import { planNative, type NativeDoc } from './native/native-plan';
import { missingFilesOf, planMoves } from './native/move-plan';
import { planAdoption } from './native/adopt-plan';
import { surveyAdoption } from './native/adopt-survey';
import { nativePathOf, pathKey } from './native/native-paths';
import { surveyNative } from './native/native-survey';
import { planSync, type Plan, type PlanInput } from './sync-plan';
import { readSyncRecords } from './sync-records';

export type Survey = {
  state: LinkState;
  coverage: Coverage;
  scan: ScannedFile[];
  remote: Map<string, RemoteFact>;
  plan: Plan;
  // The native files the plan judged: each one's hash at survey time, by path relative to the link's dir.
  native: { hashes: ReadonlyMap<string, string | null>; docs: readonly NativeDoc[] };
  // Native documents' tabs their mirror file leaves out, by document.
  mirrorExcludes: ReadonlyMap<string, string>;
};

export async function surveyLink(input: {
  io: CliIo;
  // Its log prints `[sync] …`.
  ctx: VerbContext;
  link: LinkFile;
  host: string;
  stateDir: string;
  coverage?: Coverage;
  scope?: PlanInput['scope'];
  // `--take file|livedoc <path>`, by path relative to the link's dir.
  takes?: ReadonlyMap<string, 'file' | 'livedoc'>;
}): Promise<Survey> {
  const { io, ctx, link, host } = input;
  const { level } = link.mirror;
  ctx.log(
    `link ${await linkIdOf(link.path)} level ${level} folder ${link.covers.folder ?? '-'} documents ${link.covers.documents.length}`,
  );
  const state = await readLinkState(io, input.stateDir, link.path);
  const coverage = input.coverage ?? (await readCoverage(ctx, link));
  const scan = await scanMirrorDir(io, link, host);
  const records = await readSyncRecords(io, link, null);
  for (const path of records.ignored) ctx.log(`record-ignored ${path}`);
  for (const read of records.records.values())
    if (read.kind === 'partial') ctx.log(`record-partial ${read.path} ${read.reason}`);
  const recordedIds = [...records.records.values()].flatMap((r) =>
    r.kind === 'valid' ? [r.record.document] : [],
  );
  const scope = input.scope ?? null;
  const trackedIds = scan.flatMap((s) => (s.class === 'tracked' ? [s.file.document.id] : []));
  const wanted = [
    ...new Set([
      ...coverage.documents.map((d) => d.id),
      ...(level === 'files' ? [...trackedIds, ...recordedIds] : Object.keys(state.documents)),
    ]),
  ].filter((id) => scope === null || scope.documents.has(id));
  const remote = await readRemoteFacts(
    ctx,
    host,
    wanted,
    new Set(level === 'files' ? trackedIds : []),
  );
  const native = await surveyNative({
    io,
    ctx,
    link,
    host,
    tree: mirrorTree(io, link),
    coverage,
    remote,
    records: records.records,
  });
  // The mirror flow sees a native document's other tabs only.
  const mirrorRemote = new Map([...remote, ...native.mirrorFacts]);
  const mirrored = planSync({
    level,
    scan,
    coverage,
    remote: mirrorRemote,
    recorded: state.documents,
    scope,
    nativeOnly: native.nativeOnly,
  });
  const natives = planNative({
    level,
    docs: native.docs,
    records: records.records,
    hashes: native.hashes,
    scope,
    takes: input.takes ?? new Map(),
  });
  // The files of the directory that are no document yet (native-files.md "Adopting files"), and the moves among them
  // ("Renames and moves"): judged only by a whole pass.
  const judgeLocalFiles = async () => {
    const owned = [
      ...native.docs.flatMap((d) =>
        d.extension === null ? [] : [nativePathOf(d.folderPath, d.name, d.extension)],
      ),
      ...[...records.records.values()].flatMap((r) => (r.kind === 'valid' ? [r.record.path] : [])),
    ];
    const claimed = new Map(owned.map((p) => [pathKey(p), p]));
    const { candidates, present } = await surveyAdoption({
      io,
      ctx,
      link,
      tree: mirrorTree(io, link),
      mirrorPaths: scan.map((s) => s.path),
      ownedPaths: new Set(owned),
    });
    const placing = {
      link,
      coveredFolderId: coverage.folder?.id ?? null,
      tree: coverage.tree,
      claimed,
      present,
    };
    const moves = planMoves({
      ...placing,
      missing: missingFilesOf(natives.actions, native.docs),
      candidates,
    });
    return {
      moves,
      adopted: planAdoption({
        ...placing,
        candidates: candidates.filter((c) => !moves.paired.has(c.path)),
      }),
    };
  };
  const local =
    level === 'files' && scope === null
      ? await judgeLocalFiles()
      : { moves: { actions: [], judged: new Set<string>() }, adopted: [] };
  // A missing file a move explains is no delete.
  const nativeActions = natives.actions.filter(
    (a) =>
      !(a.kind === 'report' && a.reason === 'deleted' && local.moves.judged.has(a.documentId!)),
  );
  for (const a of local.moves.actions)
    if (a.kind === 'native-move') natives.states.set(a.documentId, 'moved');
  const plan: Plan = {
    actions: [...mirrored.actions, ...nativeActions, ...local.moves.actions, ...local.adopted],
    states: new Map([...mirrored.states, ...natives.states]),
    names: new Map([...mirrored.names, ...native.docs.map((d) => [d.documentId, d.name] as const)]),
  };
  for (const [id, s] of plan.states) ctx.log(`state ${id} ${s}`);
  return {
    state,
    coverage,
    scan,
    remote,
    plan,
    native: { hashes: native.hashes, docs: native.docs },
    mirrorExcludes: native.mirrorExcludes,
  };
}
