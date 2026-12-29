// The command of Reflex, asked by a script of ours (docs/specs/017-telemetry/reflex.md). A Reflex that is away holds
// nothing up: the log of the run then says what was not taken.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const PATIENCE_MS = 5 * 60_000;

/** Where docs.nu tells, as the hosted profile has it. */
function hostedReflex() {
  const { REFLEX_URL } = JSON.parse(readFileSync(join(ROOT, 'apps/api/hosted-vars.json'), 'utf8'));
  const { origin, pathname } = new URL(REFLEX_URL);
  return { origin, project: pathname.slice(1) };
}

/**
 * Hands something of this project over, such as `handToReflex('the words', 'vocabulary', 'words.json')`.
 * It says whether Reflex took it.
 *
 * @param {string} what
 * @param {string} command
 * @param {...string} args
 */
export function handToReflex(what, command, ...args) {
  const { origin, project } = hostedReflex();
  const { status } = spawnSync('pnpm', ['exec', 'reflex', command, project, ...args], {
    cwd: join(ROOT, 'packages/telemetry-client'),
    // The command asks Reflex itself; the pages tell their own project there.
    env: { ...process.env, REFLEX_URL: origin },
    stdio: 'inherit',
    timeout: PATIENCE_MS,
  });
  if (status !== 0) console.log(`::warning::[reflex] ${what} were not taken`);
  return status === 0;
}

/** Whether there is a key to hand anything over with; without one the log says that nothing is. */
export function hasReflexKey() {
  if (process.env.REFLEX_KEY) return true;
  console.log('::warning::[reflex] REFLEX_KEY is not set, so nothing is handed over');
  return false;
}
