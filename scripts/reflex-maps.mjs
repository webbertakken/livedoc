// The source maps of a release, on their way to Reflex (docs/specs/017-telemetry/reflex.md "Lines of our code"). Tested in
// apps/help/lib/reflex-maps.test.ts.
import {
  cpSync,
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { decode, encode } from '@jridgewell/sourcemap-codec';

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

/** @typedef {{ version: number, sources: string[], names?: string[], mappings: string }} SourceMap */

/**
 * The source map of a packed Worker as Reflex takes it: at most 8 MB, where the api's has 40. What is left tells the
 * file and the line of our own code, by its path in the repository. Code of a package says nothing there, and neither
 * does each column of a line.
 *
 * @param {SourceMap} map
 * @param {(source: string) => string} pathOf
 * @returns {SourceMap}
 */
export function linesOfOurs({ version, sources, mappings }, pathOf) {
  const isOurs = sources.map((source) => !source.includes('node_modules/'));
  const lines = decode(mappings).map((line) => {
    let last = '';
    return line.flatMap((segment) => {
      const [column, source, row] = segment;
      const isTold = source !== undefined && isOurs[source];
      const where = isTold ? `${source}:${row}` : '';
      if (where === last) return [];
      last = where;
      return [isTold ? [column, source, row, 0] : [column]];
    });
  });
  return {
    version,
    sources: sources.map((source, index) => (isOurs[index] ? pathOf(source) : '')),
    mappings: encode(/** @type {Parameters<typeof encode>[0]} */ (lines)),
  };
}

/**
 * Lays the packed scripts of the Workers, each with its map, beside those of the apps.
 *
 * @param {readonly string[]} scripts
 * @param {string} root the repository
 * @param {string} into
 * @returns {number} how many maps there are
 */
export function gatherWorkerMaps(scripts, root, into) {
  const packed = scripts.filter((script) => existsSync(`${script}.map`));
  for (const script of packed) {
    const map = JSON.parse(readFileSync(`${script}.map`, 'utf8'));
    const ours = linesOfOurs(map, (source) => relative(root, resolve(dirname(script), source)));
    cpSync(script, join(into, basename(script)));
    writeFileSync(join(into, `${basename(script)}.map`), JSON.stringify(ours));
  }
  return packed.length;
}
