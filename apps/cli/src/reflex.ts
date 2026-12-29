// What a run tells Reflex (docs/specs/017-telemetry/reflex.md "The CLI", docs/specs/015-api/cli.md "Telemetry"): which
// command ran, how it ended, and the kind of a fault of our own. Reflex asks somebody at a terminal once, and tells
// nothing before a yes. A build that is not our own release tells nothing and asks nothing.

import { readConfig, resolveProfile, DEFAULT_HOST } from './config/profiles';
import { CLI_VERSION } from './config/version';
import { splitGlobals } from './dispatch/globals';
import { route } from './dispatch/route';
import type { CliIo } from './io';
import { EXIT, type ExitCode } from './output/exit-codes';
import { telemetryOffReason } from './telemetry';

const OUR_REFLEX = 'https://reflex.webber.workers.dev/webber/livedoc';
const WHAT_WE_COLLECT = 'https://docs.nu/help/privacy-and-security/what-we-collect/';

/** Set as the package is built for npm (scripts/build.mjs), so neither the source nor a fork's build tells anything. */
const isReleased = () => process.env.LIVEDOC_CLI_RELEASED === 'true';

export type ToldRun = {
  /** A fault of our own, that the command said in its own words. */
  fault: (thrown: unknown) => void;
  /** Once the command is done: `telemetry on` and `off` are the switch of this as well. */
  ended: (code: ExitCode) => void;
};

const SILENT: ToldRun = { fault: () => {}, ended: () => {} };

/** The commands that are the switch of our own count, and of this. */
const SWITCH: Readonly<Record<string, 'on' | 'off'>> = {
  'telemetry.on': 'on',
  'telemetry.off': 'off',
};

/** What this run is, or null when nothing of it may be told. */
async function toldRun(argv: readonly string[], io: CliIo) {
  const { globals, words } = splitGlobals(argv);
  const config = await readConfig(io);
  // Whoever hosts LiveDoc themselves is no concern of ours.
  if (resolveProfile(globals, io, config).host !== DEFAULT_HOST) return null;
  const routed = route(words);
  // Help and the version are read before anybody decides to use it.
  if (routed.kind !== 'verb' || globals.help || globals.version) return null;
  const turns = SWITCH[routed.verb.id] ?? null;
  if (globals.noTelemetry || (turns === null && telemetryOffReason(io, config))) return null;
  // A script reads the output, or git waits for its hook: nobody is there to answer.
  const isForAPerson = !globals.mode.json && !globals.mode.quiet && !words.includes('--hook');
  return { turns, asks: turns === null && isForAPerson };
}

/** Called once, before the command itself, for it may have to ask. It never fails a command. */
export async function tellOfRun(
  argv: readonly string[],
  io: CliIo,
  load = () => import('./reflex-tool'),
): Promise<ToldRun> {
  if (!isReleased()) return SILENT;
  // A command line that cannot be read is told by the command, not here.
  const run = await toldRun(argv, io).catch(() => null);
  if (!run) return SILENT;
  const { cliWords, tellReflex } = await load();
  const reflex = await tellReflex({
    reflex: OUR_REFLEX,
    version: CLI_VERSION,
    vocabulary: cliWords(),
    about: WHAT_WE_COLLECT,
    asks: run.asks,
  });
  return {
    fault: reflex.error,
    ended: (code) => {
      if (run.turns && code === EXIT.done) reflex.turn(run.turns);
    },
  };
}
