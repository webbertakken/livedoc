// Hands Reflex what this release of docs.nu may tell it, and which line of our code each line of its packed scripts came
// from (docs/specs/017-telemetry/reflex.md "The words", "Lines of our code"). It runs after the build and before a deploy,
// because Reflex refuses a word that it was not handed. A Reflex that is away holds no release up: the run then
// says so, and the pages tell less until the next one.
//
//   REFLEX_KEY=... NEXT_PUBLIC_BUILD_ID=<commit> node scripts/hand-over-to-reflex.mjs
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handToReflex, hasReflexKey } from './reflex-command.mjs';
import { dropMaps, gatherMaps, gatherWorkerMaps } from './reflex-maps.mjs';

const ROOT = join(import.meta.dirname, '..');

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

function handOver() {
  if (!hasReflexKey()) return;

  const folder = mkdtempSync(join(tmpdir(), 'reflex-'));
  const words = join(folder, 'words.json');
  writeFileSync(words, writtenBy('scripts/reflex-words.ts'));
  handToReflex('the words of this release', 'vocabulary', words);
  // After the words, for Reflex refuses a name for an event that it does not know.
  const names = join(folder, 'names.json');
  writeFileSync(names, writtenBy('scripts/reflex-names.ts'));
  handToReflex('the names of this release', 'names', names);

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
  if (version && maps > 0) handToReflex('the source maps of this release', 'maps', version, site);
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
