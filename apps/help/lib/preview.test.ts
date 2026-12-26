import { describe, expect, it } from 'vitest';
import {
  branchLabel,
  previewNames,
  previewLine,
  prNumber,
  isTransientStatus,
  previewsByPr,
  teardownOrder,
  CF_RETRY_DELAYS_MS,
  CF_UNSEEN_DELAYS_MS,
  isUnseenWorker,
  isRetriedDeployFailure,
} from '../../../scripts/preview.mjs';
import { PREVIEW_APPS, configOf } from '../../../scripts/preview-config.mjs';

// scripts/preview.mjs derives a pull request's preview deployment from the production wrangler configs
// (docs/specs/016-platform/preview-deployments.md). It lives here with the other repo-wide guards because
// scripts/ belongs to no workspace.

const names = previewNames(12, 'webber', 'feat/live-cursors');

describe('previewNames', () => {
  it('names resources after the pull request and the address after its branch', () => {
    expect(names).toEqual({
      prefix: 'docs-nu-pr-12',
      d1: 'docs-nu-pr-12',
      bucket: 'docs-nu-pr-12-images',
      host: 'feat-live-cursors.preview.docs.nu',
      origin: 'https://feat-live-cursors.preview.docs.nu',
      workersDevOrigin: 'https://docs-nu-pr-12-router.webber.workers.dev',
    });
  });
});

describe('branchLabel', () => {
  it('keeps a branch name that is already a DNS label', () => {
    expect(branchLabel('pr-previews')).toBe('pr-previews');
  });

  it('lowercases and turns every run of other characters into one hyphen', () => {
    expect(branchLabel('Feat/Live_Cursors')).toBe('feat-live-cursors');
    expect(branchLabel('fix//two..dots')).toBe('fix-two-dots');
  });

  it('never starts or ends with a hyphen', () => {
    expect(branchLabel('/release/')).toBe('release');
    expect(branchLabel('-x-')).toBe('x');
  });

  it('fits a DNS label, keeping long names apart by a hash of the full name', () => {
    const long = 'a'.repeat(70);
    const label = branchLabel(long);
    expect(label.length).toBeLessThanOrEqual(63);
    expect(label).toMatch(/^a+-[0-9a-f]{6}$/);
    expect(branchLabel(`${long}b`)).not.toBe(label);
  });

  it('refuses a branch with nothing left to name it by', () => {
    for (const bad of ['', '///', '...', undefined]) {
      expect(() => branchLabel(bad)).toThrow(/branch/);
    }
  });
});

describe('prNumber', () => {
  it('accepts a positive whole number', () => {
    expect(prNumber('12')).toBe(12);
  });

  it('refuses anything that is not one', () => {
    for (const bad of [undefined, '', '0', '-1', '1.5', '12a', '../12']) {
      expect(() => prNumber(bad)).toThrow(/pull request number/);
    }
  });
});

describe('PREVIEW_APPS', () => {
  it('deploys the PDF reader before the api, which binds it, and the router, which binds the rest, last', () => {
    expect(PREVIEW_APPS.slice(0, 2)).toEqual(['pdf-reader', 'api']);
    expect(PREVIEW_APPS.at(-1)).toBe('router');
    expect([...PREVIEW_APPS].sort()).toEqual(
      ['api', 'help', 'live', 'marketing', 'pdf-reader', 'router', 'telemetry'].sort(),
    );
  });

  it('gives each worker a config of its own, though two lie in one folder', () => {
    expect(configOf('router')).toEqual({
      dir: 'router',
      source: 'wrangler.toml',
      preview: 'wrangler.preview.json',
    });
    const places = PREVIEW_APPS.map((app) => configOf(app)).map(
      ({ dir, preview }) => dir + preview,
    );
    expect(new Set(places).size).toBe(PREVIEW_APPS.length);
  });
});

describe('previewLine', () => {
  it('names the short commit and the branch host, nothing else', () => {
    expect(previewLine('1eb158a0fd7f03c3172a64168a54ac6e7cc9fea9', 'feat/Live_Cursors')).toBe(
      'Live preview (`1eb158a`): https://feat-live-cursors.preview.docs.nu',
    );
  });

  it('refuses a commit that is not a full hex sha', () => {
    expect(() => previewLine('main', 'x')).toThrow(/commit/);
  });
});

// docs/specs/016-platform/preview-deployments.md "Lifecycle": the sweep finds every preview by its names, and a
// teardown deletes every worker named for the pull request, a retired app's included.
describe('previewsByPr', () => {
  it('groups every preview resource by its pull request, and leaves anything else alone', () => {
    const previews = previewsByPr({
      workers: [
        'docs-nu-pr-11-router',
        'docs-nu-pr-11-community',
        'docs-nu-pr-15-community',
        'docs-nu-api',
        'docs-nu-pr-0-api',
        'docs-nu-pr-x-api',
        'code-reviewer',
      ],
      databases: ['docs-nu-pr-11', 'docs-nu', 'docs-nu-pr-11-extra'],
      buckets: ['docs-nu-pr-376-images', 'docs-nu-images', 'docs-nu-pr-11-files'],
    });
    expect([...previews.keys()]).toEqual([11, 15, 376]);
    expect(previews.get(11)).toEqual({
      workers: ['docs-nu-pr-11-community', 'docs-nu-pr-11-router'],
      d1: 'docs-nu-pr-11',
      bucket: null,
    });
    expect(previews.get(15)).toEqual({
      workers: ['docs-nu-pr-15-community'],
      d1: null,
      bucket: null,
    });
    expect(previews.get(376)).toEqual({ workers: [], d1: null, bucket: 'docs-nu-pr-376-images' });
  });

  it('finds nothing on an account with no previews', () => {
    expect(previewsByPr({ workers: [], databases: [], buckets: [] }).size).toBe(0);
  });
});

describe('teardownOrder', () => {
  it('deletes the router first, the api after what binds it, then any worker of a retired app', () => {
    const workers = [...PREVIEW_APPS, 'community'].map((app) => `docs-nu-pr-7-${app}`);
    expect(teardownOrder(7, workers)).toEqual([
      'docs-nu-pr-7-router',
      'docs-nu-pr-7-live',
      'docs-nu-pr-7-help',
      'docs-nu-pr-7-telemetry',
      'docs-nu-pr-7-marketing',
      'docs-nu-pr-7-api',
      'docs-nu-pr-7-pdf-reader',
      'docs-nu-pr-7-community',
    ]);
    expect(teardownOrder(7, ['docs-nu-pr-7-community'])).toEqual(['docs-nu-pr-7-community']);
  });
});

describe('isTransientStatus', () => {
  it('asks again on a rate limit or a server error, never on a refusal', () => {
    expect([429, 500, 502, 503, 504].every(isTransientStatus)).toBe(true);
    expect([200, 400, 403, 404, 409].some(isTransientStatus)).toBe(false);
    expect(CF_RETRY_DELAYS_MS).toEqual([2_000, 4_000]);
  });
});

// preview-deployments.md "Lifecycle": a worker deployed moments ago that Cloudflare does not see yet is asked about again.
describe('isUnseenWorker', () => {
  it('knows Cloudflare’s 404 with 10007, and no other answer', () => {
    const unseen = {
      success: false,
      errors: [{ code: 10007, message: 'This Worker does not exist on your account.' }],
    };
    expect(isUnseenWorker(404, unseen)).toBe(true);
    expect(isUnseenWorker(404, { success: false, errors: [{ code: 10000 }] })).toBe(false);
    expect(isUnseenWorker(403, unseen)).toBe(false);
    expect(isUnseenWorker(404, null)).toBe(false);
    expect(CF_UNSEEN_DELAYS_MS).toEqual([2_000, 4_000, 8_000, 16_000]);
  });
});

// preview-deployments.md "Lifecycle": the deploy failures Cloudflare causes and a later try mends are retried; any
// other stops the deploy.
describe('isRetriedDeployFailure', () => {
  it.each([
    [
      'a new worker not visible yet',
      '✘ [ERROR] This Worker does not exist on your account. [code: 10007]',
    ],
    [
      'its migration tag not readable yet',
      "✘ [ERROR] Actor migration tag precondition failed, got tag '' when expected tag is 'v3'. x [code: 10079]",
    ],
    [
      'a static asset upload Cloudflare failed',
      'Asset upload failed. Retrying... 5 of 5 attempts.\n✘ [ERROR] A request to the Cloudflare API (/accounts/***/workers/assets/upload?base64=true) failed.\n  An unknown error has occurred. Please contact support: https://cfl.re/3WgEyrH [code: -1]',
    ],
  ])('retries %s', (_, output) => {
    expect(isRetriedDeployFailure(output)).toBe(true);
  });

  it.each([
    [
      'a build error',
      '✘ [ERROR] Build failed with 1 error: src/index.ts:1:1: ERROR: Unexpected "}"',
    ],
    [
      'another API request',
      '✘ [ERROR] A request to the Cloudflare API (/accounts/***/workers/scripts/x) failed.',
    ],
    ['nothing said', ''],
  ])('stops on %s', (_, output) => {
    expect(isRetriedDeployFailure(output)).toBe(false);
  });
});
