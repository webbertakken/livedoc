// One command, start to end (docs/specs/015-api/cli.md): global flags, routing, help,
// the verb's input, the profile and credential, the host's capabilities, the handler, and what it prints. The
// exit code is one of eight; stdout carries data only.

import type { StormExportInput } from './commands/storm-export';
import type { SpreadsheetDownloadInput } from './commands/spreadsheet-download';
import type { TextDocumentDownloadInput } from './commands/text-document-download';
import type { PdfPreviewInput } from './commands/pdf-preview';
import type { PdfDownloadInput } from './commands/pdf-download';
import type { PdfImportInput } from './commands/pdf-import';
import type { PdfViewHereInput } from './commands/pdf-read-here';
import type { TextDocumentImportInput } from './commands/text-document-import';
import type { SpreadsheetImportInput } from './commands/spreadsheet-import';
import type { NotebookImportInput } from './notebook/import';
import type { NotebookSendInput } from './notebook/send';
import { graphLint, renderSkill, type Verb, type VerbContext } from '@livedoc/agent-verbs';
import { DOCUMENT_FORMAT } from '@livedoc/api-schema';
import { resolveCredential } from './auth/credentials';
import { callApi, guideOf, installSkill, login, logout, status } from './commands/local';
import { exportAll, type ExportInput } from './commands/export';
import { linkInit, linkLs, linksFor, linkStatus } from './commands/link';
import { pullDocument, type PullInput } from './commands/pull';
import { pullFileOf, pullFileView, type ViewInput } from './commands/pull-file-views';
import { pushFile, type PushInput } from './commands/push';
import { syncLinks } from './commands/sync';
import { passThroughLine } from './commands/sync-hook';
import { waitFor, type WaitInput } from './commands/wait';
import { watch, type WatchInput } from './commands/watch';
import { pairWorkbench, type PairInput } from './commands/workbench-pair';
import { askCapabilities, loadCapabilities } from './config/capabilities';
import { withTelemetry, type ConfigFile } from './config/config-file';
import { configDir } from './config/paths';
import { readConfig, resolveProfile, type Profile } from './config/profiles';
import { CLI_VERSION, isBelow, UPGRADE_HINT } from './config/version';
import { debugLog, type DebugLog } from './debug';
import { fieldsOf } from './dispatch/fields';
import { splitGlobals, type Globals } from './dispatch/globals';
import { parseVerbArgs } from './dispatch/parse-flags';
import { route } from './dispatch/route';
import { resourceHelp, topHelp, verbHelp } from './help/help';
import type { CliIo } from './io';
import { CliError, formatError } from './output/cli-error';
import { EXIT, exitCodeForStatus, type ExitCode } from './output/exit-codes';
import { failureOf } from './output/failure-of';
import { render } from './output/print';
import { inputReader } from './input';
import type { LinkFile } from './link/link-file';
import { fileReadCopies } from './sync/read-copies';
import { reportApiFailure, sendCliUsed, setTelemetry, type TelemetrySink } from './telemetry';
import { transport } from './transport';

type Input = Record<string, unknown>;

// The failures a pre-commit hook lets the commit through on: no credential, LiveDoc out of reach or busy.
const HOOK_PASSES: ReadonlySet<number> = new Set([EXIT.auth, EXIT.failure, EXIT.rateLimited]);
// The verbs that act on the repository links at or below the working directory.
const LINKED_VERBS = ['link.status', 'link.ls', 'sync'];

// The verbs that read no profile, no credential and no api.
function runOffline(io: CliIo, verb: Verb, input: Input, log: DebugLog): Promise<unknown> | null {
  if (verb.id === 'guide') return Promise.resolve(guideOf(input.topic as string | undefined));
  if (verb.id === 'skill.print') return Promise.resolve({ text: renderSkill() });
  if (verb.id === 'skill.install') return installSkill(io, input.to as string | undefined);
  // The git hooks and the records' merge driver work on the work tree alone (repository-link.md "Git").
  if (verb.id === 'link.hooks')
    return import('./commands/link-hooks').then(({ linkHooks }) =>
      linkHooks(io, input.action as 'install' | 'uninstall'),
    );
  if (verb.id === 'link.merge-driver')
    return import('./commands/merge-driver').then(({ mergeDriver }) =>
      mergeDriver(io, input as { base: string; ours: string; theirs: string; path: string }),
    );
  // The render handlers load the icon catalogues and the PNG renderer: only when a render runs.
  if (verb.id === 'graph.render')
    return import('./commands/render').then(({ renderGraph }) =>
      renderGraph(io, inputReader(io), input as { file: string; png?: string; svg?: string }, log),
    );
  if (verb.id === 'graph.lint') {
    const file = input.file as string;
    return inputReader(io)(file).then((text) =>
      graphLint(text, file === '-' ? 'stdin' : file, input.compare as string | undefined, log),
    );
  }
  return null;
}

// What a command reported to once it knew the host: the telemetry sink and the config that may turn it off.
type Reporting = { sink: TelemetrySink; config: ConfigFile; host: string };

async function writeTelemetrySetting(io: CliIo, on: boolean): Promise<void> {
  const path = `${configDir(io)}/config.toml`;
  await io.files.mkdir(configDir(io), 0o700);
  await io.files.write(path, withTelemetry((await io.files.read(path)) ?? '', on));
}

async function runOnline(
  io: CliIo,
  verb: Verb,
  input: Input,
  profile: Profile,
  log: DebugLog,
  reporting: (sink: TelemetrySink) => void,
  json: boolean,
  links: readonly LinkFile[],
) {
  const signsIn = verb.id === 'auth.login';
  const caps = await (signsIn ? askCapabilities : loadCapabilities)(io, profile, log);
  const sink: TelemetrySink = { io, apiBase: caps.apiBase, log };
  reporting(sink);
  if (verb.id === 'telemetry.on' || verb.id === 'telemetry.off') {
    const on = verb.id === 'telemetry.on';
    return setTelemetry(on, sink, () => writeTelemetrySetting(io, on));
  }
  if (!caps.authEnabled)
    throw new CliError({
      exit: EXIT.auth,
      code: 'auth',
      message: `${profile.host} has no sign-in, so the CLI cannot act there`,
    });
  // A verb that works on document files reads and writes them in the bundled format; a host storing a newer one
  // would hand it documents it cannot keep (step 6).
  if (verb.files && caps.documentFormat !== undefined && caps.documentFormat > DOCUMENT_FORMAT) {
    log(`format refused ${caps.documentFormat} > ${DOCUMENT_FORMAT}`);
    throw new CliError({
      exit: EXIT.rejected,
      code: 'version',
      message: `${profile.host} stores documents in format ${caps.documentFormat}; this livedoc reads format ${DOCUMENT_FORMAT}`,
      hint: UPGRADE_HINT,
    });
  }
  const http = transport(io, caps.apiBase, log);
  if (signsIn) return login(io, profile, http.forToken, input, caps.oauthIssuer, log);
  const credential = await resolveCredential(io, profile.name);
  log(`credential ${credential?.source ?? 'none'}`);
  if (!credential)
    throw new CliError({
      exit: EXIT.auth,
      code: 'auth',
      message: `not signed in to ${profile.host}`,
      hint: 'livedoc auth login --with-token, or set LIVEDOC_TOKEN',
    });
  // `api` writes unless it only reads.
  const writes =
    verb.id === 'api' ? String(input.method).toUpperCase() !== 'GET' : verb.behaviour !== 'read';
  if (writes && caps.minVersion && isBelow(CLI_VERSION, caps.minVersion)) {
    log(`floor refused ${CLI_VERSION} < ${caps.minVersion}`);
    throw new CliError({
      exit: EXIT.rejected,
      code: 'version',
      message: `${profile.host} accepts writes from livedoc ${caps.minVersion} or later; this is ${CLI_VERSION}`,
      hint: UPGRADE_HINT,
    });
  }
  // A stored credential is read again if the api refuses it mid-command; an env token cannot change.
  const api = http.forCredential(
    credential.token,
    credential.source === 'env'
      ? null
      : async () => (await resolveCredential(io, profile.name))?.token ?? null,
  );
  if (verb.id === 'auth.status') return status(io, profile, api, credential.source);
  if (verb.id === 'auth.logout') return logout(io, profile, api, credential.source);
  if (verb.id === 'api')
    return callApi(io, api, input as { method: string; path: string; body?: string });
  const ctx: VerbContext = {
    api,
    host: profile.host,
    useShareCode: http.useShareCode,
    log,
    notice: (line) => io.stderr(`${line}\n`),
    now: io.now,
    newId: () => crypto.randomUUID(),
    sleep: io.sleep,
    readInput: inputReader(io),
    copies: fileReadCopies(io, profile.name, log),
  };
  if (verb.id === 'tab.render') {
    const { renderTab } = await import('./commands/render');
    return renderTab(
      io,
      ctx,
      input as { doc: string; tab?: string; range?: string; png?: string; svg?: string },
    );
  }
  if (verb.id === 'export') return exportAll(io, ctx, profile.host, input as ExportInput);
  if (verb.id === 'spreadsheet.download') {
    const { spreadsheetDownload } = await import('./commands/spreadsheet-download');
    return spreadsheetDownload(io, ctx, input as SpreadsheetDownloadInput);
  }
  if (verb.id === 'spreadsheet.import') {
    const { spreadsheetImport } = await import('./commands/spreadsheet-import');
    return spreadsheetImport(io, ctx, input as SpreadsheetImportInput);
  }
  if (verb.id === 'notebook.import') {
    const { notebookImport } = await import('./notebook/import');
    return notebookImport(io, ctx, input as NotebookImportInput);
  }
  if (verb.id === 'notebook.send') {
    const { notebookSend } = await import('./notebook/send');
    return notebookSend(io, ctx, input as NotebookSendInput);
  }
  if (verb.id === 'pdf.download') {
    const { pdfDownload } = await import('./commands/pdf-download');
    return pdfDownload(io, ctx, input as PdfDownloadInput);
  }
  if (verb.id === 'pdf.import') {
    const { pdfImport } = await import('./commands/pdf-import');
    return pdfImport(io, ctx, input as PdfImportInput);
  }
  // Past the server's cap, a PDF is read here (agents.md "What a view reads").
  if (verb.id === 'pdf.view') {
    const { pdfViewOrHere } = await import('./commands/pdf-read-here');
    return pdfViewOrHere(
      ctx,
      input as PdfViewHereInput,
      () => verb.run!(ctx, input) as Promise<{ text: string }>,
    );
  }
  if (verb.id === 'pdf.preview') {
    const { pdfPreview } = await import('./commands/pdf-preview');
    return pdfPreview(io, ctx, input as PdfPreviewInput);
  }
  if (verb.id === 'text-document.download') {
    const { textDocumentDownload } = await import('./commands/text-document-download');
    return textDocumentDownload(io, ctx, input as TextDocumentDownloadInput);
  }
  if (verb.id === 'text-document.import') {
    const { textDocumentImport } = await import('./commands/text-document-import');
    return textDocumentImport(io, ctx, input as TextDocumentImportInput);
  }
  if (verb.id === 'storm.export') {
    const { stormExport } = await import('./commands/storm-export');
    return stormExport(io, ctx, input as StormExportInput);
  }
  if (verb.id === 'pull') return pullDocument(io, ctx, input as PullInput);
  if (verb.id === 'push') return pushFile(io, ctx, profile.host, input as PushInput);
  if (verb.id === 'wait') return waitFor(io, ctx, caps.apiBase, input as WaitInput);
  if (verb.id === 'watch') return watch(io, ctx, caps.apiBase, input as WatchInput, json);
  if (verb.id === 'link.init') return linkInit(io, ctx, input);
  if (verb.id === 'link.status') return linkStatus(io, ctx, links, Boolean(input.all));
  if (verb.id === 'link.ls') return linkLs(io, ctx, links, input.limit as number);
  if (verb.id === 'sync') return syncLinks(io, ctx, caps.apiBase, links, input);
  if (verb.id === 'workbench.pair') return pairWorkbench(io, api, input as PairInput, json, log);
  return verb.run!(ctx, input);
}

// The verb's input from its words; a verb whose input takes `json` asks the api for JSON under --json.
function inputOf(verb: Verb, words: string[], globals: Globals): Input {
  const parsed = parseVerbArgs(verb, words) as Input;
  return globals.mode.json && fieldsOf(verb.input).some((f) => f.key === 'json')
    ? { ...parsed, json: true }
    : parsed;
}

function exitOf(verb: Verb, output: unknown): ExitCode {
  if (verb.id === 'api') {
    const { status } = output as { status: number };
    return status >= 400 ? exitCodeForStatus(status) : EXIT.done;
  }
  return (verb.exitCode?.(output) ?? EXIT.done) as ExitCode;
}

export async function run(
  argv: readonly string[],
  given: CliIo,
  // A fault of our own, beside what is said of it on stderr (reflex.ts).
  onFault: (thrown: unknown) => void = () => {},
): Promise<ExitCode> {
  let io = given;
  const log = debugLog(io);
  let host = 'the host';
  let json = false;
  // Set once the host is known, from inside runOnline.
  const reported: { current: Reporting | null } = { current: null };
  let verbId: string | null = null;
  // A pre-commit hook's sync (repository-link.md "The hooks"): never in the way unless a link asks to block.
  let hook: { block: boolean } | null = null;
  try {
    const { globals, words } = splitGlobals(argv);
    json = globals.mode.json;
    if (globals.noTelemetry) io = { ...io, env: { ...io.env, LIVEDOC_TELEMETRY: '0' } };
    if (globals.version) {
      io.stdout(`${CLI_VERSION}\n`);
      return EXIT.done;
    }
    const routed = route(words);
    if (routed.kind !== 'verb' || globals.help) {
      io.stdout(
        routed.kind === 'top'
          ? topHelp()
          : routed.kind === 'resource'
            ? resourceHelp(routed.resource)
            : verbHelp(routed.verb),
      );
      return EXIT.done;
    }
    const { verb } = routed;
    verbId = verb.id;
    log(`command ${verb.id}`);
    const input = inputOf(verb, routed.rest, globals);
    // A pull file named as <doc> is read here, offline (CLI70).
    const pulled = await pullFileOf(io, input);
    let pending = pulled
      ? Promise.resolve(pullFileView(verb, input as ViewInput, pulled, io.now(), log))
      : runOffline(io, verb, input, log);
    if (!pending) {
      const config = await readConfig(io);
      const profile = resolveProfile(globals, io, config);
      host = profile.host;
      log(`profile ${profile.name} host ${profile.host} source ${profile.source}`);
      // A link's host is checked against the profile's before any request (RL5).
      const links = LINKED_VERBS.includes(verb.id)
        ? // A hook runs at the work tree's top: every link below it (repository-link.md "The hooks").
          await linksFor(
            io,
            Boolean(input.all || input.hook),
            profile,
            config,
            verb.id.replace('.', ' '),
          )
        : [];
      if (verb.id === 'sync' && input.hook) hook = { block: links.some((l) => l.hooks.block) };
      pending = runOnline(
        io,
        verb,
        input,
        profile,
        log,
        (sink) => {
          reported.current = { sink, config, host: profile.host };
        },
        globals.mode.json,
        links,
      );
    }
    const value = await pending;
    io.stdout(render(verb, value, globals.mode));
    const code = exitOf(verb, value);
    log(`exit ${code}`);
    const reporting = reported.current;
    if (code === EXIT.done && reporting && !verb.id.startsWith('telemetry.'))
      await sendCliUsed(
        verb.telemetryType?.(input) ?? verb.id,
        reporting.sink,
        reporting.config,
        reporting.host,
      );
    return code;
  } catch (err) {
    const reporting = reported.current;
    if (reporting && verbId) await reportApiFailure(err, verbId, reporting.sink, reporting.config);
    const failure = failureOf(err, host);
    // What the internal error's hint asks a reporter to run again with: the error itself, its stack included.
    if (failure.code === 'internal') {
      log(`internal ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
      onFault(err);
    }
    log(`exit ${failure.exit} ${failure.code}`);
    if (hook && !hook.block && HOOK_PASSES.has(failure.exit)) {
      io.stderr(`${passThroughLine(failure.message)}\n`);
      return EXIT.done;
    }
    io.stderr(formatError(failure, json));
    return failure.exit;
  }
}
