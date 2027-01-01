// The nightly canvas performance run's I/O (docs/specs/008-canvas/canvas-performance.md "Measuring";
// .github/workflows/canvas-perf.yml). Dependency-free.
//
//   node e2e/perf/nightly.mjs previous   the commit the last successful run measured, or nothing
//   node e2e/perf/nightly.mjs report     the budget table, to the job summary
//
// `previous` reads GITHUB_TOKEN, GITHUB_REPOSITORY and GITHUB_API_URL (Actions sets it);
// `report` reads GITHUB_SHA and GITHUB_STEP_SUMMARY.
import { appendFileSync, readFileSync } from 'node:fs';

const env = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`[canvas-perf] missing ${name}`);
  return value;
};

async function previous() {
  const base = process.env.GITHUB_API_URL ?? 'https://api.github.com';
  const path = '/actions/workflows/canvas-perf.yml/runs?branch=main&status=success&per_page=1';
  const res = await fetch(`${base}/repos/${env('GITHUB_REPOSITORY')}${path}`, {
    headers: {
      Authorization: `Bearer ${env('GITHUB_TOKEN')}`,
      Accept: 'application/vnd.github+json',
    },
  });
  if (!res.ok) throw new Error(`[canvas-perf] GET ${path}: ${res.status} ${await res.text()}`);
  const runs = await res.json();
  process.stdout.write(runs.workflow_runs[0]?.head_sha ?? '');
}

function report() {
  const rows = JSON.parse(readFileSync('test-results/perf/canvas-perf.json', 'utf8'));
  const table = readFileSync('test-results/perf/canvas-perf.md', 'utf8').trim();
  const misses = rows.filter((r) => !r.pass).length;
  const verdict = `${misses} of ${rows.length} rows over budget at ${env('GITHUB_SHA').slice(0, 9)}.`;
  appendFileSync(
    env('GITHUB_STEP_SUMMARY'),
    `## Canvas performance budget\n\n${verdict}\n\n${table}\n`,
  );
  console.log(`[canvas-perf] ${verdict}`);
}

const command = process.argv[2];
if (command === 'previous') await previous();
else if (command === 'report') report();
else throw new Error(`[canvas-perf] unknown command ${command}`);
