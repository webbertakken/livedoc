// Hands Reflex what this release of docs.nu may tell it (docs/specs/017-telemetry/reflex.md "The words"). It runs before
// a deploy, because Reflex refuses a word that it was not handed. A Reflex that is away holds no release up: the run then
// says so, and the pages tell less until the next one.
//
//   REFLEX_KEY=... node --import ./scripts/ts-source-hooks.mjs scripts/hand-over-to-reflex.mts
//   node --import ./scripts/ts-source-hooks.mjs scripts/hand-over-to-reflex.mts --print   only show the words
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pagesOf } from '../packages/next-config/pages.js';
import { siteWords } from '../packages/telemetry-client/src/reflex/words';

const ROOT = join(import.meta.dirname, '..');
const PATIENCE_MS = 120_000;

/** Every app with pages, and where it is served (docs/specs/016-platform/router-app.md). */
const APPS = [
  ['live', ''],
  ['marketing', ''],
  ['help', '/help'],
  ['telemetry', '/telemetry'],
] as const;

const words = () =>
  siteWords([
    ...new Set(APPS.flatMap(([app, path]) => pagesOf(join(ROOT, 'apps', app, 'app'), path))),
  ]);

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

  const file = join(mkdtempSync(join(tmpdir(), 'reflex-')), 'words.json');
  writeFileSync(file, JSON.stringify(words()));
  const { status } = spawnSync('pnpm', ['exec', 'reflex', 'vocabulary', project, file], {
    cwd: join(ROOT, 'packages/telemetry-client'),
    // The command asks Reflex itself; the pages tell their own project there.
    env: { ...process.env, REFLEX_URL: origin },
    stdio: 'inherit',
    timeout: PATIENCE_MS,
  });
  if (status !== 0) console.log('::warning::[reflex] the words of this release were not taken');
}

if (process.argv.includes('--print')) console.log(JSON.stringify(words(), null, 2));
else handOver();
