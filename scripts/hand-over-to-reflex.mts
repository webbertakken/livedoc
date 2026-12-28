// Hands Reflex what this release of docs.nu may tell it, and which line of our code each line of its packed scripts came
// from (docs/specs/017-telemetry/reflex.md "The words", "Lines of our code"). It runs after the build and before a deploy,
// because Reflex refuses a word that it was not handed. A Reflex that is away holds no release up: the run then
// says so, and the pages tell less until the next one.
//
//   REFLEX_KEY=... node --import ./scripts/ts-source-hooks.mjs scripts/hand-over-to-reflex.mts
//   node --import ./scripts/ts-source-hooks.mjs scripts/hand-over-to-reflex.mts --print   only show the words
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pagesOf } from '../packages/next-config/pages.js';
import { siteWords } from '../packages/telemetry-client/src/reflex/words';
import { dropMaps, gatherMaps } from './reflex-maps.mjs';

const ROOT = join(import.meta.dirname, '..');
const PATIENCE_MS = 5 * 60_000;

/** Every app with pages: where its addresses begin, and where its scripts are served (docs/specs/016-platform/router-app.md). */
const APPS = [
  { app: 'live', pagesAt: '', scriptsAt: 'live' },
  { app: 'marketing', pagesAt: '', scriptsAt: '' },
  { app: 'help', pagesAt: '/help', scriptsAt: 'help' },
  { app: 'telemetry', pagesAt: '/telemetry', scriptsAt: 'telemetry' },
] as const;

const outOf = (app: string) => join(ROOT, 'apps', app, 'out');

const words = () =>
  siteWords([
    ...new Set(
      APPS.flatMap(({ app, pagesAt }) => pagesOf(join(ROOT, 'apps', app, 'app'), pagesAt)),
    ),
  ]);

/** Runs the command of Reflex, and says in the log of the run when that did not take it. */
function reflex(what: string, args: readonly string[], address: string): void {
  const { status } = spawnSync('pnpm', ['exec', 'reflex', ...args], {
    cwd: join(ROOT, 'packages/telemetry-client'),
    // The command asks Reflex itself; the pages tell their own project there.
    env: { ...process.env, REFLEX_URL: address },
    stdio: 'inherit',
    timeout: PATIENCE_MS,
  });
  if (status !== 0) console.log(`::warning::[reflex] ${what} of this release were not taken`);
}

function handOver(): void {
  const { REFLEX_URL } = JSON.parse(
    readFileSync(join(ROOT, 'apps/api/hosted-vars.json'), 'utf8'),
  ) as { REFLEX_URL: string };
  const { origin, pathname } = new URL(REFLEX_URL);
  const project = pathname.slice(1);
  if (!process.env.REFLEX_KEY) {
    console.log('::warning::[reflex] REFLEX_KEY is not set, so nothing is handed over');
    return;
  }

  const folder = mkdtempSync(join(tmpdir(), 'reflex-'));
  const file = join(folder, 'words.json');
  writeFileSync(file, JSON.stringify(words()));
  reflex('the words', ['vocabulary', project, file], origin);

  const version = process.env.NEXT_PUBLIC_BUILD_ID;
  const site = join(folder, 'site');
  const maps = gatherMaps(
    APPS.map(({ app, scriptsAt }) => ({ out: outOf(app), servedAt: scriptsAt })),
    site,
  );
  if (version && maps > 0) reflex('the source maps', ['maps', project, version, site], origin);
  else
    console.log(`::warning::[reflex] no source maps handed over: version=${version} maps=${maps}`);
  rmSync(folder, { recursive: true });
}

if (process.argv.includes('--print')) console.log(JSON.stringify(words(), null, 2));
else {
  try {
    handOver();
  } finally {
    const dropped = APPS.map(({ app }) => dropMaps(outOf(app))).reduce((all, some) => all + some);
    console.log(`[reflex] ${dropped} source maps are taken out of what is served`);
  }
}
