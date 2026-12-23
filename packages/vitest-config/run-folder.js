import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** What `os.tmpdir()` reads: `TMPDIR` on Linux and macOS, `TEMP` then `TMP` on Windows. */
const TEMP_VARIABLES = ['TMPDIR', 'TEMP', 'TMP'];

/** Longer than any test run: nobody uses an older folder. */
export const LONGEST_RUN_MS = 24 * 3_600_000;

/** @param {string} folder */
const remove = (folder) =>
  rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });

/**
 * A run that is killed never closes its folder, so the next one removes it once it is old enough.
 *
 * @param {string} parent
 */
function removeKilledRuns(parent) {
  for (const name of readdirSync(parent)) {
    const folder = join(parent, name);
    const changed = statSync(folder, { throwIfNoEntry: false })?.mtimeMs;
    if (changed !== undefined && Date.now() - changed > LONGEST_RUN_MS) remove(folder);
  }
}

/**
 * Gives this test run a temporary folder of its own: `os.tmpdir()` answers it here and in every process started from
 * here on, so whatever a test makes there goes when the run closes it.
 *
 * @returns {() => void} closes the run: puts the variables back and removes the folder
 */
export function openRunFolder() {
  const parent = join(tmpdir(), `livedoc-tests-${process.getuid?.() ?? 0}`);
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  removeKilledRuns(parent);

  const folder = mkdtempSync(join(parent, 'run-'));
  const before = TEMP_VARIABLES.map((name) => [name, process.env[name]]);
  for (const name of TEMP_VARIABLES) process.env[name] = folder;

  return () => {
    for (const [name, value] of before) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    remove(folder);
  };
}

/** The `globalSetup` of Vitest and of Playwright: both call what it returns when the run ends. */
export default openRunFolder;
