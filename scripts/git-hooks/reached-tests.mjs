// Which tests a push runs (docs/specs/003-system-architecture/testing.md "Before a push"): those that reach a changed
// file through their imports, and those that read files, which no import names: the guards over the whole source, and
// the tests of what a fixture holds. Vitest finds both, given the changed files and every file that reads files.

import { execFileSync } from 'node:child_process';
import path from 'node:path';

/** A line that lets a file read others, or start a program that does. */
export const READS_FILES = String.raw`from '(node:)?(fs|fs/promises|child_process)'|import\.meta\.glob`;

/**
 * Helpers most of a suite imports, each with the one place it reads: they count only when something there changed.
 * @type {Readonly<Record<string, string>>}
 */
export const READS_ONLY = {
  // Every test database is made by the migrations.
  'apps/api/src/test-sqlite-d1.ts': 'apps/api/migrations',
  // The reader's binary, in the version the lockfile names.
  'packages/pdf-documents/src/engine/node-reader.ts': 'pnpm-lock.yaml',
};

// Each Vitest config imports this package, so naming one of its files would run every suite whole.
const RUNS_THE_TESTS = 'packages/vitest-config/';

// Vitest runs a whole suite when one of these changes, whichever workspace it belongs to.
const MANIFEST_OR_TEST_CONFIG = /(?:^|\/)(?:package\.json|(?:vitest|vite)\.config\.[cm]?[jt]s)$/;

/**
 * Every tracked source file of a workspace that reads files.
 * @param {string} root the repository
 * @returns {string[]} repo-relative paths
 */
export function filesThatReadFiles(root) {
  const sources = ['ts', 'tsx', 'js', 'mjs'].flatMap((ext) => [
    `apps/*.${ext}`,
    `packages/*.${ext}`,
  ]);
  return execFileSync('git', ['grep', '-lE', READS_FILES, '--', ...sources], {
    cwd: root,
    encoding: 'utf8',
  })
    .split('\n')
    .filter(
      (file) => file && !file.startsWith(RUNS_THE_TESTS) && !MANIFEST_OR_TEST_CONFIG.test(file),
    );
}

/**
 * The files whose tests a workspace runs, named from it. A manifest or a test config counts for its own workspace only.
 * @param {string} workspace its folder, repo-relative
 * @param {string[]} changedFiles repo-relative
 * @param {string[]} readers repo-relative paths of the files that read files
 * @returns {string[]}
 */
export function relatedFiles(workspace, changedFiles, readers) {
  const changed = changedFiles.filter(
    (file) => !MANIFEST_OR_TEST_CONFIG.test(file) || path.posix.dirname(file) === workspace,
  );
  const reading = readers.filter((reader) => {
    const place = READS_ONLY[reader];
    return !place || changedFiles.some((file) => file === place || file.startsWith(`${place}/`));
  });
  return [...new Set([...changed, ...reading])].map((file) => path.posix.relative(workspace, file));
}

/**
 * Runs the tests of a workspace that reach one of `files`.
 * @param {string} workspace its folder, repo-relative
 * @param {string[]} files named from the workspace
 * @returns {import('./pre-push.mjs').Step}
 */
export function reachedTestsStep(workspace, files) {
  return {
    label: `tests of ${workspace}`,
    command: 'pnpm',
    args: ['--dir', workspace, 'exec', 'vitest', 'related', '--run', '--passWithNoTests', ...files],
  };
}
