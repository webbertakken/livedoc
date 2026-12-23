// What a finished run on `main` reports (docs/specs/016-platform/deployment.md "A red main"). Used by main-red.yml;
// the pure decision is tested in apps/help/lib/main-red-report.test.ts.
//
//   CONCLUSION=<run conclusion> RUN_ID=<id> GH_REPO=owner/repo GH_TOKEN=... node scripts/main-red-report.mjs
//
// Prints the conclusion to report on the first line, then one markdown list line per job to name.

import { fileURLToPath } from 'node:url';

/** GitHub's annotation on a job it stopped at `timeout-minutes`, which concludes `cancelled` like any other. */
const TIME_LIMIT = /exceeded the maximum execution time/;
const PAGE_SIZE = 100;

/**
 * @typedef {{ name: string, url: string, conclusion: string | null, annotations: string[] }} Job
 * @param {string} conclusion the run's
 * @param {Job[]} jobs the run's, with the annotations of the cancelled ones
 * @returns {{ conclusion: string, jobs: string[] }}
 */
export function runReport(conclusion, jobs) {
  if (conclusion === 'success' || conclusion === 'skipped') return { conclusion, jobs: [] };
  const outOfTime = (job) =>
    job.conclusion === 'cancelled' && job.annotations.some((message) => TIME_LIMIT.test(message));
  if (conclusion === 'cancelled' && !jobs.some(outOfTime)) return { conclusion, jobs: [] };
  return {
    conclusion: conclusion === 'cancelled' ? 'timed_out' : conclusion,
    jobs: jobs
      .filter((job) => ['failure', 'timed_out'].includes(job.conclusion ?? '') || outOfTime(job))
      .map((job) => `- [${job.name}](${job.url})`),
  };
}

async function github(path) {
  const res = await fetch(`https://api.github.com/repos/${process.env.GH_REPO}/${path}`, {
    headers: {
      Authorization: `Bearer ${process.env.GH_TOKEN}`,
      Accept: 'application/vnd.github+json',
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`main-red-report: ${path} answered ${res.status}`);
  return res.json();
}

/** @returns {Promise<Job[]>} */
async function runJobs(runId) {
  const jobs = [];
  for (let page = 1; ; page++) {
    const body = await github(`actions/runs/${runId}/jobs?per_page=${PAGE_SIZE}&page=${page}`);
    for (const { id, name, html_url: url, conclusion } of body.jobs) {
      // A job's id is its check run's.
      const annotations =
        conclusion === 'cancelled' ? await github(`check-runs/${id}/annotations`) : [];
      jobs.push({ name, url, conclusion, annotations: annotations.map((a) => a.message) });
    }
    if (body.jobs.length < PAGE_SIZE) return jobs;
  }
}

async function main() {
  const { CONCLUSION: conclusion = '', RUN_ID: runId = '' } = process.env;
  if (!conclusion || !runId || !process.env.GH_REPO || !process.env.GH_TOKEN)
    throw new Error('main-red-report: needs CONCLUSION, RUN_ID, GH_REPO and GH_TOKEN');
  let jobs = [];
  if (conclusion !== 'success' && conclusion !== 'skipped') {
    try {
      jobs = await runJobs(runId);
    } catch (err) {
      // Only the jobs tell why a run was cancelled; a red run is reported without their names.
      if (conclusion === 'cancelled') throw err;
      console.error(String(err));
    }
  }
  const report = runReport(conclusion, jobs);
  console.log([report.conclusion, ...report.jobs].join('\n'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(String(err));
    process.exit(1);
  });
}
