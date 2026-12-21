import { describe, expect, it } from 'vitest';
import {
  PREVIEW_APPS,
  branchLabel,
  previewConfig,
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
  it('deploys the api first and the router, which binds the rest, last', () => {
    expect(PREVIEW_APPS[0]).toBe('api');
    expect(PREVIEW_APPS.at(-1)).toBe('router');
    expect([...PREVIEW_APPS].sort()).toEqual(
      ['api', 'help', 'live', 'marketing', 'router', 'telemetry'].sort(),
    );
  });
});

describe('previewConfig', () => {
  const opts = { app: 'api', names, d1Id: 'preview-d1-id' };

  it('renames the worker and serves it on workers.dev only for the router', () => {
    expect(previewConfig({ name: 'docs-nu-api' }, opts)).toMatchObject({
      name: 'docs-nu-pr-12-api',
      workers_dev: false,
      preview_urls: false,
    });
    expect(previewConfig({ name: 'docs-nu-router' }, { ...opts, app: 'router' })).toMatchObject({
      name: 'docs-nu-pr-12-router',
      workers_dev: true,
    });
  });

  it("replaces production's routes with the preview's own host, and drops every named environment", () => {
    const config = previewConfig(
      {
        name: 'docs-nu-router',
        routes: [{ pattern: 'docs.nu', custom_domain: true }],
        env: { local: { vars: { DEPLOY_ENV: 'local' } } },
      },
      { ...opts, app: 'router' },
    );
    expect(config.routes).toEqual([{ pattern: names.host, custom_domain: true }]);
    expect(config.env).toBeUndefined();
  });

  it('gives only the router a custom domain', () => {
    const config = previewConfig(
      { name: 'docs-nu-api', routes: [{ pattern: 'docs.nu/api/*' }] },
      opts,
    );
    expect(config.routes).toBeUndefined();
  });

  it("binds the preview's own workers, never production's", () => {
    const config = previewConfig(
      {
        name: 'docs-nu-router',
        services: [
          { binding: 'API', service: 'docs-nu-api' },
          { binding: 'LIVE', service: 'docs-nu-live' },
        ],
      },
      { ...opts, app: 'router' },
    );
    expect(config.services).toEqual([
      { binding: 'API', service: 'docs-nu-pr-12-api' },
      { binding: 'LIVE', service: 'docs-nu-pr-12-live' },
    ]);
  });

  it('refuses a service binding outside docs.nu', () => {
    expect(() =>
      previewConfig(
        { name: 'docs-nu-live', services: [{ binding: 'API', service: 'livedoc-api' }] },
        { ...opts, app: 'live' },
      ),
    ).toThrow(/livedoc-api/);
  });

  it("points the database and the bucket at the preview's own", () => {
    const config = previewConfig(
      {
        name: 'docs-nu-api',
        d1_databases: [
          {
            binding: 'DB',
            database_name: 'docs-nu',
            database_id: 'prod-id',
            migrations_dir: 'migrations',
          },
        ],
        r2_buckets: [{ binding: 'IMAGES', bucket_name: 'docs-nu-images' }],
      },
      opts,
    );
    expect(config.d1_databases).toEqual([
      {
        binding: 'DB',
        database_name: 'docs-nu-pr-12',
        database_id: 'preview-d1-id',
        migrations_dir: 'migrations',
      },
    ]);
    expect(config.r2_buckets).toEqual([{ binding: 'IMAGES', bucket_name: 'docs-nu-pr-12-images' }]);
  });

  it('refuses a database without the preview database id', () => {
    expect(() =>
      previewConfig(
        { name: 'docs-nu-api', d1_databases: [{ binding: 'DB', database_name: 'docs-nu' }] },
        { ...opts, d1Id: '' },
      ),
    ).toThrow(/database id/);
  });

  it('moves every rate limiter from 70xx to the shared preview range 71xx', () => {
    const config = previewConfig(
      {
        name: 'docs-nu-api',
        unsafe: {
          bindings: [
            { name: 'WRITE_RATE_LIMITER', type: 'ratelimit', namespace_id: '7001' },
            { name: 'FORM_RATE_LIMITER', type: 'ratelimit', namespace_id: '7011' },
          ],
        },
      },
      opts,
    );
    const { bindings } = config.unsafe as { bindings: { namespace_id: string }[] };
    expect(bindings.map((b) => b.namespace_id)).toEqual(['7101', '7111']);
  });

  it("refuses a rate limiter outside docs.nu's range, which could share another worker's counter", () => {
    expect(() =>
      previewConfig(
        {
          name: 'docs-nu-api',
          unsafe: { bindings: [{ name: 'X', type: 'ratelimit', namespace_id: '1001' }] },
        },
        opts,
      ),
    ).toThrow(/1001/);
  });

  it('refuses a KV namespace: previews do not run the MCP worker', () => {
    expect(() =>
      previewConfig(
        { name: 'docs-nu-mcp', kv_namespaces: [{ binding: 'OAUTH_KV', id: 'x' }] },
        { ...opts, app: 'mcp' },
      ),
    ).toThrow(/KV/);
  });

  it("locks the api's AI origin, email links and sign-in to the preview's own origin, and keeps its mail", () => {
    const config = previewConfig(
      {
        name: 'docs-nu-api',
        vars: { AI_ALLOWED_ORIGINS: 'https://docs.nu', OAUTH_ISSUER: '' },
        send_email: [{ name: 'EMAIL' }],
      },
      opts,
    );
    expect(config.vars).toEqual({
      AI_ALLOWED_ORIGINS: names.origin,
      APP_BASE_URL: names.origin,
      OAUTH_ISSUER: '',
      EMAIL_OUTBOX: '1',
    });
    expect(config).not.toHaveProperty('send_email');
  });

  it('marks the router as a preview, so every response is noindex', () => {
    const config = previewConfig({ name: 'docs-nu-router' }, { ...opts, app: 'router' });
    expect(config.vars).toEqual({ DEPLOY_ENV: 'preview' });
  });

  it('keeps everything else as production has it', () => {
    const source = {
      name: 'docs-nu-live',
      main: 'src/worker.ts',
      compatibility_date: '2026-05-29',
      assets: { directory: './out', binding: 'ASSETS' },
    };
    expect(previewConfig(source, { ...opts, app: 'live' })).toMatchObject({
      main: 'src/worker.ts',
      compatibility_date: '2026-05-29',
      assets: { directory: './out', binding: 'ASSETS' },
    });
  });

  it('leaves the production config untouched', () => {
    const source = { name: 'docs-nu-router', routes: [{ pattern: 'docs.nu' }] };
    previewConfig(source, { ...opts, app: 'router' });
    expect(source).toEqual({ name: 'docs-nu-router', routes: [{ pattern: 'docs.nu' }] });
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
  it('deletes the router first, the api last, then any worker of a retired app', () => {
    const workers = [...PREVIEW_APPS, 'community'].map((app) => `docs-nu-pr-7-${app}`);
    expect(teardownOrder(7, workers)).toEqual([
      'docs-nu-pr-7-router',
      'docs-nu-pr-7-live',
      'docs-nu-pr-7-help',
      'docs-nu-pr-7-telemetry',
      'docs-nu-pr-7-marketing',
      'docs-nu-pr-7-api',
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
