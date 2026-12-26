import { describe, expect, it } from 'vitest';
import { previewAction } from '../../../scripts/preview-run.mjs';

// docs/specs/016-platform/preview-deployments.md "Built without a key": what main does about a finished Preview run
// follows from what GitHub says of it.

const repository = 'webbertakken/livedoc';
const run = { repository, branch: 'feat/x', sha: 'a'.repeat(40), built: true };
const pull = (over: Partial<{ number: number; state: string; login: string }> = {}, head = {}) => ({
  number: over.number ?? 12,
  state: over.state ?? 'open',
  user: { login: over.login ?? 'webbertakken' },
  head: { ref: run.branch, sha: run.sha, repo: { full_name: repository }, ...head },
});

describe('previewAction', () => {
  it('deploys the build of an open pull request', () => {
    expect(previewAction(run, [pull()])).toEqual({ action: 'deploy', pr: 12 });
  });

  it('deletes the preview of a closed one, also when it closed while its build ran', () => {
    const closed = [pull({ state: 'closed' })];

    expect(previewAction({ ...run, built: false }, closed)).toEqual({ action: 'teardown', pr: 12 });
    expect(previewAction(run, closed)).toEqual({ action: 'teardown', pr: 12 });
  });

  it('deletes the closed one alone when the branch has another open', () => {
    const pulls = [pull({ number: 13 }), pull({ state: 'closed' })];

    expect(previewAction({ ...run, built: false }, pulls)).toEqual({ action: 'teardown', pr: 12 });
    expect(previewAction(run, pulls)).toEqual({ action: 'deploy', pr: 13 });
  });

  it.each([
    ['has moved on to a newer commit', pull({}, { sha: 'b'.repeat(40) })],
    ['has another branch', pull({}, { ref: 'feat/y' })],
    ['comes from a fork', pull({}, { repo: { full_name: 'someone/livedoc' } })],
    ['comes from a deleted fork', pull({}, { repo: null })],
    ['is Dependabot’s', pull({ login: 'dependabot[bot]' })],
  ])('does nothing for a pull request that %s', (_, other) => {
    expect(previewAction(run, [other])).toEqual({ action: 'none', pr: null });
  });

  it('does nothing for an open pull request without a build', () => {
    expect(previewAction({ ...run, built: false }, [pull()])).toEqual({ action: 'none', pr: null });
  });
});
