// The source maps of a release, on their way to Reflex (docs/specs/017-telemetry/reflex.md "Lines of our code"). Tested in
// apps/help/lib/reflex-maps.test.ts.
import { cpSync, existsSync, globSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';

const SCRIPTS_AND_MAPS = '_next/**/*.{js,js.map}';

/**
 * Lays the scripts of every app, each with its map, in one folder as a browser knows them: `help/_next/…`.
 *
 * @param {ReadonlyArray<{ out: string, servedAt: string }>} apps
 * @param {string} into
 * @returns {number} how many maps there are
 */
export function gatherMaps(apps, into) {
  let maps = 0;
  for (const { out, servedAt } of apps) {
    for (const file of globSync(SCRIPTS_AND_MAPS, { cwd: out })) {
      const to = join(into, servedAt, file);
      mkdirSync(dirname(to), { recursive: true });
      cpSync(join(out, file), to);
      if (file.endsWith('.map')) maps += 1;
    }
  }
  return maps;
}

/**
 * Takes every source map out of an export, so none is served.
 *
 * @param {string} out
 * @returns {number}
 */
export function dropMaps(out) {
  if (!existsSync(out)) return 0;
  const maps = globSync('**/*.map', { cwd: out });
  for (const map of maps) rmSync(join(out, map));
  return maps.length;
}
