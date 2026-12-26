import { readFileSync } from 'node:fs';
import { parse } from 'smol-toml';
import { describe, expect, it } from 'vitest';
import { previewNames } from '../../../scripts/preview.mjs';
import { PREVIEW_APPS, configOf, previewConfig } from '../../../scripts/preview-config.mjs';

// scripts/preview-config.mjs turns a pull request's wrangler configs into its preview's
// (docs/specs/016-platform/preview-deployments.md "Derived, never restated").

const names = previewNames(12, 'webber', 'feat/live-cursors');

describe('previewConfig', () => {
  const opts = { app: 'api', names, d1Id: 'preview-d1-id', built: '/build/api' };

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
        migrations_dir: '/build/api/migrations',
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
        { name: 'docs-nu-api', kv_namespaces: [{ binding: 'OAUTH_KV', id: 'x' }] },
        opts,
      ),
    ).toThrow(/kv_namespaces/);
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

  it('deploys the worker and the files the build holds, and bundles nothing itself', () => {
    const source = {
      name: 'docs-nu-live',
      main: 'src/worker.ts',
      minify: true,
      compatibility_date: '2026-05-29',
      assets: { directory: './out', binding: 'ASSETS', run_worker_first: ['/*'] },
      build: { command: 'node anything.mjs' },
    };
    expect(previewConfig(source, { ...opts, app: 'live', built: '/build/live' })).toEqual({
      name: 'docs-nu-pr-12-live',
      main: '/build/live/worker/worker.js',
      no_bundle: true,
      compatibility_date: '2026-05-29',
      workers_dev: false,
      preview_urls: false,
      assets: { directory: '/build/live/assets', binding: 'ASSETS', run_worker_first: ['/*'] },
    });
  });

  // The config is the pull request's own: whatever reaches past the preview is refused by name.
  it.each([
    ['another name', { name: 'docs-nu-router' }, /docs-nu-router/],
    ['a setting it does not know', { tail_consumers: [{ service: 'x' }] }, /tail_consumers/],
    [
      "another worker's Durable Objects",
      {
        durable_objects: { bindings: [{ name: 'R', class_name: 'R', script_name: 'docs-nu-api' }] },
      },
      /script_name/,
    ],
    [
      "a move of another worker's Durable Objects",
      {
        migrations: [
          { tag: 'v9', transferred_classes: [{ from: 'R', from_script: 'docs-nu-api', to: 'R' }] },
        ],
      },
      /transferred_classes/,
    ],
    ['raw upload metadata', { unsafe: { metadata: { bindings: [] } } }, /metadata/],
    [
      'a raw binding',
      { unsafe: { bindings: [{ name: 'K', type: 'kv_namespace' }] } },
      /kv_namespace/,
    ],
    [
      "another environment's worker",
      { services: [{ binding: 'A', service: 'docs-nu-live', environment: 'x' }] },
      /environment/,
    ],
    [
      'modules outside the worker',
      { rules: [{ type: 'Data', globs: ['../../**/*'] }] },
      /outside its worker/,
    ],
  ])('refuses %s', (_, settings, message) => {
    expect(() => previewConfig({ name: 'docs-nu-api', ...settings }, opts)).toThrow(message);
  });

  it.each(PREVIEW_APPS)('takes the config %s has now, and names nothing of production', (app) => {
    const { dir, source: production } = configOf(app);
    const source = parse(
      readFileSync(new URL(`../../${dir}/${production}`, import.meta.url), 'utf8'),
    );
    const config = previewConfig(source, { ...opts, app, built: `/build/${app}` });

    expect(config).not.toHaveProperty('build');
    expect(JSON.stringify(config)).not.toMatch(
      /docs-nu(?!-pr-12)|"70\d\d"|33fca348|"(www\.)?docs\.nu"/,
    );
  });

  it('leaves the production config untouched', () => {
    const source = { name: 'docs-nu-router', routes: [{ pattern: 'docs.nu' }] };
    previewConfig(source, { ...opts, app: 'router' });
    expect(source).toEqual({ name: 'docs-nu-router', routes: [{ pattern: 'docs.nu' }] });
  });
});
