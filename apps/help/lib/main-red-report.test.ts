import { describe, expect, it } from 'vitest';
import { runReport } from '../../../scripts/main-red-report.mjs';

const TIME_LIMIT = 'The job has exceeded the maximum execution time of 30m0s';

const job = (name: string, conclusion: string, annotations: string[] = []) => ({
  name,
  url: `https://example.test/${name}`,
  conclusion,
  annotations,
});

// docs/specs/016-platform/deployment.md "A red main".
describe('runReport', () => {
  it('reports a cancelled run as timed out when a job was stopped at its time limit', () => {
    const jobs = [job('Analyze', 'cancelled', [TIME_LIMIT, 'The operation was canceled.'])];
    expect(runReport('cancelled', jobs)).toEqual({
      conclusion: 'timed_out',
      jobs: ['- [Analyze](https://example.test/Analyze)'],
    });
  });

  it('leaves a run cancelled for any other reason unreported', () => {
    const jobs = [job('Analyze', 'cancelled', ['The operation was canceled.'])];
    expect(runReport('cancelled', jobs)).toEqual({ conclusion: 'cancelled', jobs: [] });
  });

  it('leaves a run cancelled before any job started unreported', () => {
    expect(runReport('cancelled', [])).toEqual({ conclusion: 'cancelled', jobs: [] });
  });

  it('names the failed, timed out and time-limited jobs of a failed run, and no others', () => {
    const jobs = [
      job('Build', 'success'),
      job('Checks', 'failure'),
      job('Tests', 'timed_out'),
      job('Shard', 'cancelled', [TIME_LIMIT]),
      job('Sibling', 'cancelled'),
    ];
    expect(runReport('failure', jobs)).toEqual({
      conclusion: 'failure',
      jobs: [
        '- [Checks](https://example.test/Checks)',
        '- [Tests](https://example.test/Tests)',
        '- [Shard](https://example.test/Shard)',
      ],
    });
  });

  it('passes a green run through, naming no job', () => {
    expect(runReport('success', [job('Build', 'success')])).toEqual({
      conclusion: 'success',
      jobs: [],
    });
  });
});
