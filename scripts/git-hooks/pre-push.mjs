// The pre-push hook (docs/specs/003-system-architecture/testing.md "Before a push"): the secret scan, the format, the
// lint, the types and the tests nearest to what the push changes since its merge base with origin/main. CI runs
// everything.
//
//   .githooks/pre-push -> node scripts/git-hooks/pre-push.mjs (the push's refs on stdin)

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { testsFor, testSteps } from './near-tests.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE_REF = 'origin/main';
const ZERO_SHA = /^0+$/;

// The extensions `pnpm format:check` covers (package.json).
const FORMATTED = /\.(?:ts|tsx|js|jsx|json|md|yml|yaml)$/;

/**
 * One check: `<command> <args>`. An optional step whose command is not installed is skipped, saying so.
 * @typedef {{ label: string, command: 'pnpm' | 'gitleaks', args: string[], optional?: boolean }} Step
 */

/**
 * @param {string} label
 * @param {string[]} args
 * @returns {Step}
 */
const pnpmStep = (label, args) => ({ label, command: 'pnpm', args });

/**
 * The secret scan of every commit the push sends, intermediate ones included: a secret added and
 * removed again still lands in the public history. It runs whatever the net diff, and first, being
 * the cheapest check and the one whose failure cannot be undone by a later commit.
 * @param {string} base the merge base with origin/main
 * @returns {Step}
 */
export function secretScanStep(base) {
  return {
    label: 'secret scan',
    command: 'gitleaks',
    args: ['git', '--no-banner', '--redact', `--log-opts=${base}..HEAD`],
    optional: true,
  };
}

/**
 * The checks for a push's changed files, in the order they run; each is `pnpm <args>`.
 * @param {string[]} changedFiles repo-relative paths changed since the merge base, deletions excluded
 * @param {string[]} tests the tests it runs, repo-relative
 * @returns {Step[]}
 */
export function prePushPlan(changedFiles, tests) {
  if (changedFiles.length === 0) return [];
  const formatted = changedFiles.filter((f) => FORMATTED.test(f));
  return [
    ...(formatted.length > 0
      ? [pnpmStep('format', ['exec', 'prettier', '--check', ...formatted])]
      : []),
    pnpmStep('lint', ['exec', 'turbo', 'run', 'lint', '--affected']),
    pnpmStep('lint of scripts', ['lint:scripts']),
    pnpmStep('typecheck', ['typecheck']),
    ...testSteps(tests),
  ];
}

/**
 * What a push sends to branches, whatever it calls them here (`HEAD`, a sha), and where each stood before, null for a
 * new one: git writes one line per ref, `<local ref> <local sha> <remote ref> <remote sha>`. Deletions and tags carry
 * nothing to check.
 * @param {string} stdin
 * @returns {{ sha: string, before: string | null }[]}
 */
export function pushedCommits(stdin) {
  return stdin
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter(
      ([, localSha, remoteRef]) =>
        remoteRef?.startsWith('refs/heads/') && localSha && !ZERO_SHA.test(localSha),
    )
    .map(([, localSha, , remoteSha]) => ({
      sha: /** @type {string} */ (localSha),
      before: remoteSha && !ZERO_SHA.test(remoteSha) ? remoteSha : null,
    }));
}

/**
 * An environment without what git tells a hook about the repository: with `GIT_DIR` set, a test that runs git in a folder
 * of its own would read this repository, or write to it.
 * @template {Record<string, string | undefined>} T
 * @param {T} env
 * @param {string[]} gitsOwn the variables `git rev-parse --local-env-vars` names
 * @returns {T}
 */
export function withoutGitsOwn(env, gitsOwn) {
  const kept = Object.entries(env).filter(([name]) => !gitsOwn.includes(name));
  return /** @type {T} */ (Object.fromEntries(kept));
}

/** @param {string[]} args */
function git(...args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
}

/** @param {string[]} args what `git diff` compares */
const filesThatDiffer = (...args) =>
  git('diff', '--name-only', '--diff-filter=d', ...args)
    .split('\n')
    .filter(Boolean);

/**
 * Those of `changed` that are new since the branch was pushed last; all of them when it never was, or when nobody here
 * has what it held.
 * @param {string[]} changed
 * @param {string | null} before
 */
function newSince(changed, before) {
  if (before === null) return changed;
  try {
    const since = new Set(filesThatDiffer(before, 'HEAD'));
    return changed.filter((file) => since.has(file));
  } catch {
    console.log(
      `[pre-push] ${before.slice(0, 9)}, where the branch stood, is not here: all it changes is new`,
    );
    return changed;
  }
}

function main() {
  const pushed = pushedCommits(readFileSync(0, 'utf8'));
  if (pushed.length === 0) {
    console.log('[pre-push] nothing to check: the push sends no branch commits');
    return 0;
  }
  const head = git('rev-parse', 'HEAD');
  const others = pushed.filter(({ sha }) => sha !== head);
  if (others.length > 0) {
    console.log(
      `[pre-push] skipped: the push sends ${others.map(({ sha }) => sha.slice(0, 9)).join(', ')}, not the checked-out HEAD; CI checks it`,
    );
    return 0;
  }
  let base;
  try {
    base = git('merge-base', 'HEAD', BASE_REF);
  } catch {
    console.error(`[pre-push] failed: no merge base with ${BASE_REF}; run \`git fetch origin\``);
    return 1;
  }
  const changed = filesThatDiffer(base, 'HEAD');
  const { tests, left } = testsFor(newSince(changed, pushed[0].before), {
    // One that was removed and not committed yet is still listed.
    files: git('ls-files', 'apps', 'packages')
      .split('\n')
      .filter((file) => existsSync(path.join(ROOT, file))),
    read: (file) => readFileSync(path.join(ROOT, file), 'utf8'),
  });
  const plan = prePushPlan(changed, tests);
  if (plan.length === 0) {
    console.log(`[pre-push] nothing changed since ${BASE_REF} (${base.slice(0, 9)})`);
  } else {
    console.log(
      `[pre-push] ${changed.length} files changed since ${BASE_REF} (${base.slice(0, 9)}): ${tests.length} tests are near what is new, CI runs the other ${left}`,
    );
  }
  const steps = [secretScanStep(base), ...plan];
  const env = {
    ...withoutGitsOwn(process.env, git('rev-parse', '--local-env-vars').split('\n')),
    TURBO_SCM_BASE: base,
    TURBO_SCM_HEAD: 'HEAD',
  };
  const started = Date.now();
  for (const step of steps) {
    console.log(`[pre-push] ${step.label}: ${step.command} ${step.args.slice(0, 6).join(' ')}`);
    const run = spawnSync(step.command, step.args, {
      cwd: ROOT,
      stdio: 'inherit',
      env,
    });
    if (
      step.optional &&
      /** @type {NodeJS.ErrnoException | undefined} */ (run.error)?.code === 'ENOENT'
    ) {
      console.warn(
        `[pre-push] skipped: ${step.label}; ${step.command} is not installed (CI still runs it)`,
      );
      continue;
    }
    if (run.status !== 0) {
      console.error(`[pre-push] failed: ${step.label} (exit ${run.status ?? run.signal})`);
      return 1;
    }
  }
  console.log(`[pre-push] passed in ${Math.round((Date.now() - started) / 1000)} s`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
