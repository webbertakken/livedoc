// Which pull request a finished Preview run belongs to, and what is to be done about its preview
// (docs/specs/016-platform/preview-deployments.md "Built without a key"). Run by preview-deploy.yml on main. Only what
// GitHub itself says counts: the run's branch and commit, the pull requests it knows, and whether a build was kept.
// Nothing is read from the build.
//
//   node scripts/preview-run.mjs find                    writes action, pr, branch and sha to $GITHUB_OUTPUT
//   node scripts/preview-run.mjs status <sha> <state> <url>   the preview's check on the pull request
//
// Needs GITHUB_TOKEN and GITHUB_REPOSITORY; `find` also RUN_ID, RUN_BRANCH and RUN_SHA.

import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The artifact preview.yml keeps a pull request's build in. */
export const BUILD_ARTIFACT = 'preview-build';
/** The name of the check on the pull request. */
const CHECK = 'Deploy preview';
const DESCRIPTIONS = {
  pending: 'Deploying',
  success: 'The preview answers',
  failure: 'The deploy failed; Details has its log',
};

/**
 * @typedef {{ number: number, state: string, user: { login: string } | null, head: { ref: string, sha: string, repo: { full_name: string } | null } }} PullRequest
 * @param {{ repository: string, branch: string, sha: string, built: boolean }} run
 * @param {PullRequest[]} pulls the pull requests from the run's branch, open and closed
 * @returns {{ action: 'deploy' | 'teardown' | 'none', pr: number | null }}
 */
export function previewAction({ repository, branch, sha, built }, pulls) {
  // A pull request that has moved on since has a newer run of its own.
  const own = pulls
    .filter(
      ({ head, user }) =>
        head.repo?.full_name === repository &&
        head.ref === branch &&
        head.sha === sha &&
        user?.login !== 'dependabot[bot]',
    )
    .sort((a, b) => b.number - a.number);
  const open = own.find(({ state }) => state === 'open');
  const closed = own.find(({ state }) => state !== 'open');
  if (built && open) return { action: 'deploy', pr: open.number };
  // Closed, or closed while its build was still running.
  if (closed) return { action: 'teardown', pr: closed.number };
  return { action: 'none', pr: null };
}

async function github(method, route, body) {
  const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repository } = process.env;
  if (!token || !repository) throw new Error('preview: set GITHUB_TOKEN and GITHUB_REPOSITORY');
  const res = await fetch(`https://api.github.com/repos/${repository}${route}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`preview: GitHub answered ${res.status} to ${method} ${route}`);
  return res.json();
}

async function find() {
  const {
    GITHUB_REPOSITORY: repository = '',
    GITHUB_OUTPUT: output,
    RUN_ID: id = '',
    RUN_BRANCH: branch = '',
    RUN_SHA: sha = '',
  } = process.env;
  if (!/^\d+$/.test(id) || !branch || !/^[0-9a-f]{40}$/.test(sha))
    throw new Error('preview: set RUN_ID, RUN_BRANCH and RUN_SHA');
  const query = new URLSearchParams({
    head: `${repository.split('/')[0]}:${branch}`,
    state: 'all',
    per_page: '100',
  });
  const pulls = await github('GET', `/pulls?${query}`);
  const { artifacts } = await github('GET', `/actions/runs/${id}/artifacts?per_page=100`);
  const built = artifacts.some(({ name }) => name === BUILD_ARTIFACT);
  const { action, pr } = previewAction({ repository, branch, sha, built }, pulls);
  console.log(`[preview] run=${id} sha=${sha} built=${built} action=${action} pr=${pr ?? 'none'}`);
  if (output) appendFileSync(output, `action=${action}\npr=${pr ?? ''}\n`);
}

async function status(sha, state, url) {
  if (!/^[0-9a-f]{40}$/.test(sha ?? '')) throw new Error(`preview: not a full commit sha: ${sha}`);
  if (!Object.hasOwn(DESCRIPTIONS, state ?? ''))
    throw new Error(`preview: no such state: ${state}`);
  await github('POST', `/statuses/${sha}`, {
    state,
    context: CHECK,
    description: DESCRIPTIONS[state],
    target_url: url,
  });
  console.log(`[preview] check "${CHECK}" on ${sha}: ${state}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [command, ...args] = process.argv.slice(2);
  const run =
    command === 'find'
      ? find()
      : command === 'status'
        ? status(...args)
        : Promise.reject(
            new Error('usage: node scripts/preview-run.mjs find | status <sha> <state> <url>'),
          );
  run.catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
