// Which tests a push runs (docs/specs/003-system-architecture/testing.md "Before a push"): those of the change itself,
// the guards of the workspaces it touches, and the nearest tests of each file it changes. CI runs them all.

import path from 'node:path';

/** The most tests a push runs for being near its change: some five minutes of the processor. Safe range: 50 to 300. */
export const NEAR_TESTS_MOST = 150;
/** How many imports away a test is still near: one more finds the test of a list that names the changed file. */
const IMPORTS_AWAY = 2;

/** What lets a test read files, or start a program that does. The shared guards read a site's whole source. */
export const READS_FILES =
  /from '(?:node:)?(?:fs|fs\/promises|child_process)'|import\.meta\.glob|from '@livedoc\/tailwind-config/;

/**
 * Helpers most of a suite imports, each with the one place it reads: they count as changed when something there did.
 * @type {Readonly<Record<string, string>>}
 */
export const READS_ONLY = {
  // Every test database is made by the migrations.
  'apps/api/src/test-sqlite-d1.ts': 'apps/api/migrations',
  // The reader's binary, in the version the lockfile names.
  'packages/pdf-documents/src/engine/node-reader.ts': 'pnpm-lock.yaml',
};

const WORKSPACE = /^(?:apps|packages)\/[^/]+(?=\/)/;
/** Workspaces whose tests watch the code and the docs of all the others: what the help quotes, what telemetry counts. */
const WATCHERS = ['apps/help', 'apps/telemetry', 'packages/source-ast'];
const CODE = /\.[cm]?[jt]sx?$/;
const TEST = /\.test\.[cm]?[jt]sx?$/;
const IMPORT = /(?:\bfrom|\bimport|\bimport\(|\bvi\.mock\()\s*'([^']+)'/g;
/** What an import may leave out of a file's name, or say otherwise. */
const ENDINGS = ['', '.ts', '.tsx', '.mts', '.mjs', '.js', '/index.ts', '/index.tsx'];

/**
 * The tracked files of the repository, and what each holds.
 * @typedef {{ files: readonly string[], read: (file: string) => string }} Repository
 */

/** @param {string} file the workspace it lies in, '' for a file in none */
const workspaceOf = (file) => WORKSPACE.exec(file)?.[0] ?? '';

/**
 * The files of its own workspace that a file imports. Another workspace is imported by its one entry, which says
 * nothing of what is near.
 * @param {string} file
 * @param {string} text
 * @param {ReadonlySet<string>} tracked
 */
function importsOf(file, text, tracked) {
  return [...text.matchAll(IMPORT)].flatMap(([, name]) => {
    const from = name.startsWith('@/') ? workspaceOf(file) : path.posix.dirname(file);
    if (!/^(?:\.|@\/)/.test(name)) return [];
    const target = path.posix.join(from, name.replace(/^@\//, ''));
    const found = ENDINGS.flatMap((end) => [target + end, target.replace(/\.[cm]?js$/, end)]).find(
      (each) => tracked.has(each),
    );
    return found === undefined ? [] : [found];
  });
}

/**
 * How many folders two files have in common.
 * @param {string} a
 * @param {string} b
 */
function sharedFolders(a, b) {
  const [ours, theirs] = [a, b].map((file) => path.posix.dirname(file).split('/'));
  const apart = ours.findIndex((folder, depth) => folder !== theirs[depth]);
  return apart === -1 ? ours.length : apart;
}

/**
 * The tests that import a file, itself or through one file more: the fewest imports first, then those in the nearest
 * folder.
 * @param {string} changed
 * @param {ReadonlyMap<string, readonly string[]>} importers of each file
 * @returns {string[]}
 */
function nearestTo(changed, importers) {
  const seen = new Set([changed]);
  /** @type {string[]} */
  const nearest = [];
  let edge = [changed];
  for (let away = 1; away <= IMPORTS_AWAY; away += 1) {
    edge = [...new Set(edge.flatMap((file) => importers.get(file) ?? []))].filter(
      (file) => !seen.has(file),
    );
    for (const file of edge) seen.add(file);
    nearest.push(
      ...edge
        .filter((file) => TEST.test(file))
        .sort((a, b) => sharedFolders(b, changed) - sharedFolders(a, changed)),
    );
  }
  return nearest;
}

/**
 * The first of each list, then the second of each, and so on, each value once.
 * @param {string[][]} lists
 */
function inTurn(lists) {
  const longest = Math.max(0, ...lists.map((list) => list.length));
  const turns = Array.from({ length: longest }, (_, turn) =>
    lists.flatMap((list) => list[turn] ?? []),
  );
  return [...new Set(turns.flat())];
}

/**
 * The tests a push of `changed` runs, and how many it leaves to CI.
 * @param {readonly string[]} changed repo-relative paths
 * @param {Repository} repository
 * @returns {{ tests: string[], left: number }}
 */
export function testsFor(changed, { files, read }) {
  const testFiles = files.filter((file) => TEST.test(file));
  if (changed.length === 0) return { tests: [], left: testFiles.length };
  const helpers = Object.entries(READS_ONLY)
    .filter(([, place]) => changed.some((file) => file === place || file.startsWith(`${place}/`)))
    .map(([helper]) => helper);
  const all = [...new Set([...changed, ...helpers])];
  const touched = new Set(all.map(workspaceOf).filter(Boolean));
  const names = changed.map((file) => `/${path.posix.basename(file)}`);

  /** @param {string} test */
  const isGuard = (test) => {
    if (WATCHERS.includes(workspaceOf(test))) return true;
    const text = read(test);
    if (!READS_FILES.test(text)) return false;
    return touched.has(workspaceOf(test)) || names.some((name) => text.includes(name));
  };
  const always = new Set([
    ...changed.filter((file) => TEST.test(file)),
    ...testFiles.filter(isGuard),
  ]);

  const tracked = new Set(files);
  /** @type {Map<string, string[]>} */
  const importers = new Map();
  for (const file of files) {
    if (!CODE.test(file) || !touched.has(workspaceOf(file))) continue;
    for (const imported of importsOf(file, read(file), tracked)) {
      const known = importers.get(imported);
      if (known) known.push(file);
      else importers.set(imported, [file]);
    }
  }
  // In turn, so that a file nearly every test imports leaves room for the tests of the others.
  const near = inTurn(all.map((file) => nearestTo(file, importers))).filter(
    (test) => !always.has(test),
  );
  const tests = [...always, ...near.slice(0, NEAR_TESTS_MOST)];
  return { tests, left: testFiles.length - tests.length };
}

/**
 * Runs the tests of each workspace by themselves.
 * @param {readonly string[]} tests repo-relative paths
 * @returns {import('./pre-push.mjs').Step[]}
 */
export function testSteps(tests) {
  const workspaces = [...new Set(tests.map(workspaceOf))];
  return workspaces.map((workspace) => {
    const own = tests.filter((test) => workspaceOf(test) === workspace);
    return {
      label: `tests of ${workspace} (${own.length})`,
      command: 'pnpm',
      args: [
        ...['--dir', workspace, 'exec', 'vitest', 'run'],
        ...own.map((test) => path.posix.relative(workspace, test)),
      ],
    };
  });
}
