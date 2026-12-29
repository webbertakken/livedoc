// Hands Reflex what this release of docs.nu may tell it, and which line of our code each line of its packed scripts came
// from (docs/specs/017-telemetry/reflex.md "The words", "Lines of our code"). It runs after the build and before a deploy,
// because Reflex refuses a word that it was not handed. A Reflex that is away holds no release up: the run then
// says so, and the pages tell less until the next one.
//
//   REFLEX_KEY=... NEXT_PUBLIC_BUILD_ID=<commit> node scripts/hand-over-to-reflex.mjs
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dropMaps, gatherMaps, gatherWorkerMaps } from './reflex-maps.mjs';

const ROOT = join(import.meta.dirname, '..');
const PATIENCE_MS = 5 * 60_000;

/** Every app with pages, and where its scripts are served (docs/specs/016-platform/router-app.md). */
const APPS = [
  { app: 'live', scriptsAt: 'live' },
  { app: 'marketing', scriptsAt: '' },
  { app: 'help', scriptsAt: 'help' },
  { app: 'telemetry', scriptsAt: 'telemetry' },
];

/** The packed script of every Worker that tells, named as its own stack names it. */
const WORKERS = ['apps/api/dist/index.js', 'apps/mcp/dist/mcp-worker.js'];

/** @param {string} app */
const outOf = (app) => join(ROOT, 'apps', app, 'out');

/**
 * What a script of apps/telemetry writes of this release, as JSON.
 *
 * @param {string} script
 */
function writtenBy(script) {
  const { status, stdout } = spawnSync(
    process.execPath,
    ['--import', join(ROOT, 'scripts/ts-source-hooks.mjs'), script],
    {
      cwd: join(ROOT, 'apps/telemetry'),
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  );
  if (status !== 0) throw new Error(`${script} could not write`);
  return stdout;
}

/**
 * Runs the command of Reflex, and says in the log of the run when that did not take it.
 *
 * @param {string} what
 * @param {readonly string[]} args
 * @param {string} address
 */
function reflex(what, args, address) {
  const { status } = spawnSync('pnpm', ['exec', 'reflex', ...args], {
    cwd: join(ROOT, 'packages/telemetry-client'),
    // The command asks Reflex itself; the pages tell their own project there.
    env: { ...process.env, REFLEX_URL: address },
    stdio: 'inherit',
    timeout: PATIENCE_MS,
  });
  if (status !== 0) console.log(`::warning::[reflex] ${what} of this release were not taken`);
}

function handOver() {
  const { REFLEX_URL } = JSON.parse(readFileSync(join(ROOT, 'apps/api/hosted-vars.json'), 'utf8'));
  const { origin, pathname } = new URL(REFLEX_URL);
  const project = pathname.slice(1);
  if (!process.env.REFLEX_KEY) {
    console.log('::warning::[reflex] REFLEX_KEY is not set, so nothing is handed over');
    return;
  }

  const folder = mkdtempSync(join(tmpdir(), 'reflex-'));
  const words = join(folder, 'words.json');
  writeFileSync(words, writtenBy('scripts/reflex-words.ts'));
  reflex('the words', ['vocabulary', project, words], origin);
  // After the words, for Reflex refuses a name for an event that it does not know.
  const names = join(folder, 'names.json');
  writeFileSync(names, writtenBy('scripts/reflex-names.ts'));
  reflex('the names', ['names', project, names], origin);

  const version = process.env.NEXT_PUBLIC_BUILD_ID;
  const site = join(folder, 'site');
  const maps =
    gatherMaps(
      APPS.map(({ app, scriptsAt }) => ({ out: outOf(app), servedAt: scriptsAt })),
      site,
    ) +
    gatherWorkerMaps(
      WORKERS.map((script) => join(ROOT, script)),
      ROOT,
      site,
    );
  if (version && maps > 0) reflex('the source maps', ['maps', project, version, site], origin);
  else
    console.log(`::warning::[reflex] no source maps handed over: version=${version} maps=${maps}`);
  rmSync(folder, { recursive: true });
}

try {
  handOver();
} catch (reason) {
  // Counting never holds a release up.
  console.log(`::warning::[reflex] nothing is handed over: ${reason}`);
} finally {
  const dropped = APPS.map(({ app }) => dropMaps(outOf(app))).reduce((all, some) => all + some);
  console.log(`[reflex] ${dropped} source maps are taken out of what is served`);
}
