// A pull request's wrangler config, as its preview deploys it (docs/specs/016-platform/preview-deployments.md
// "Derived, never restated"). The config comes from the pull request, so it is a stranger's: every setting is
// written out anew from a closed list, and a setting outside it is refused. Nothing in the result names a command,
// or a resource outside the preview.

import path from 'node:path';

const PRODUCTION_PREFIX = 'docs-nu-';

/**
 * Deploy order: the PDF reader before the api, which binds it, the api before the apps that bind it, and the router,
 * which binds the other five, last.
 */
export const PREVIEW_APPS = [
  'pdf-reader',
  'api',
  'marketing',
  'telemetry',
  'help',
  'live',
  'router',
];

/** The config a preview is deployed with, beside the production one. */
export const PREVIEW_CONFIG = 'wrangler.preview.json';

/** Where a worker's production config lies, and the preview's own beside it. @param {string} app */
export const configOf = (app) =>
  app === 'pdf-reader'
    ? { dir: 'api', source: 'pdf-reader.toml', preview: `pdf-reader.${PREVIEW_CONFIG}` }
    : { dir: app, source: 'wrangler.toml', preview: PREVIEW_CONFIG };

/** Settings that change nothing outside the worker itself: carried over as they are. */
const CARRIED = [
  'compatibility_date',
  'compatibility_flags',
  'limits',
  'observability',
  'triggers',
  'upload_source_maps',
];
/** Settings a preview has its own of, or does without: read here, or left behind. */
const REPLACED = [
  'name',
  'main',
  'build',
  'minify',
  'workers_dev',
  'preview_urls',
  'routes',
  'env',
  'send_email',
  'assets',
  'rules',
  'vars',
  'services',
  'durable_objects',
  'migrations',
  'd1_databases',
  'r2_buckets',
  'unsafe',
];

/** `docs-nu-<app>` → `docs-nu-pr-<n>-<app>`; anything else is not docs.nu's and is refused. */
export function previewWorker(name, prefix) {
  if (typeof name !== 'string' || !name.startsWith(PRODUCTION_PREFIX)) {
    throw new Error(`preview: ${name} is not a docs.nu worker`);
  }
  return `${prefix}-${name.slice(PRODUCTION_PREFIX.length)}`;
}

/**
 * The bundled worker in an app's folder of the build: wrangler names a bundle after its source file.
 * @param {string} built @param {Record<string, any>} config
 */
export function workerEntry(built, config) {
  return path.join(built, 'worker', `${path.parse(config.main).name}.js`);
}

/**
 * The named settings of a table, and no other: one outside the list is refused by name.
 * @param {string} what the table, as an error names it
 * @param {Record<string, any>} table
 * @param {string[]} known
 * @param {string[]} [left] settings that are known and left behind
 */
function only(what, table, known, left = []) {
  const strange = Object.keys(table).filter((key) => !known.includes(key) && !left.includes(key));
  if (strange.length > 0) {
    throw new Error(
      `preview: ${what} sets ${strange.join(', ')}, which previews do not know; scripts/preview-config.mjs on main says what they take`,
    );
  }
  return Object.fromEntries(Object.entries(table).filter(([key]) => known.includes(key)));
}

/** Rate limiter ids are account-wide: production holds 70xx, every preview shares 71xx. */
function previewLimiter(app, binding) {
  if (binding.type !== 'ratelimit') {
    throw new Error(`preview: ${app} has an unsafe binding of type ${binding.type}`);
  }
  const limiter = only(`${app} rate limiter`, binding, ['name', 'type', 'namespace_id', 'simple']);
  const id = String(limiter.namespace_id);
  if (!/^70\d\d$/.test(id)) {
    throw new Error(
      `preview: rate limiter ${limiter.name} uses ${id}, outside docs.nu's 7001-7099`,
    );
  }
  return { ...limiter, namespace_id: `71${id.slice(2)}` };
}

/** Durable Object migrations inside the worker: `transferred_classes` would take another worker's objects. */
function previewMigration(app, migration) {
  const own = only(`${app} migration`, migration, [
    'tag',
    'new_classes',
    'new_sqlite_classes',
    'renamed_classes',
    'deleted_classes',
  ]);
  own.renamed_classes?.forEach((rename) => only(`${app} class rename`, rename, ['from', 'to']));
  return own;
}

/** Which of the worker's files are modules, matched inside the worker's folder alone. */
function previewRule(app, rule) {
  const own = only(`${app} rule`, rule, ['type', 'globs', 'fallthrough']);
  if (own.globs?.some((glob) => path.isAbsolute(glob) || glob.split(/[\\/]/).includes('..'))) {
    throw new Error(`preview: ${app} has a rule for files outside its worker`);
  }
  return own;
}

/**
 * A pull request's wrangler config, as its preview deploys it.
 * @param {Record<string, any>} config the parsed wrangler.toml of the pull request
 * @param {{ app: string, names: { prefix: string, d1: string, bucket: string, host: string, origin: string }, d1Id: string, built: string }} options
 *   `built` is the app's folder in the preview's build, as an absolute path
 * @returns {Record<string, any>} the preview's wrangler config, as wrangler.preview.json holds it
 */
export function previewConfig(config, { app, names, d1Id, built }) {
  if (config.name !== `${PRODUCTION_PREFIX}${app}`) {
    throw new Error(`preview: ${app} is named ${config.name}, not ${PRODUCTION_PREFIX}${app}`);
  }
  /** @type {Record<string, any>} */
  const out = {
    ...only(app, structuredClone(config), CARRIED, REPLACED),
    name: previewWorker(config.name, names.prefix),
    workers_dev: app === 'router',
    preview_urls: false,
  };
  if (config.main) {
    // The build bundled the worker already: deployed as it is, so wrangler runs no build of the pull request's.
    out.main = workerEntry(built, config);
    out.no_bundle = true;
  }
  if (config.rules) out.rules = config.rules.map((rule) => previewRule(app, rule));
  if (config.assets) {
    out.assets = {
      ...only(
        `${app} assets`,
        config.assets,
        ['binding', 'html_handling', 'not_found_handling', 'run_worker_first'],
        ['directory'],
      ),
      directory: path.join(built, 'assets'),
    };
  }
  if (config.services) {
    out.services = config.services.map((service) => {
      const own = only(`${app} service`, service, ['binding', 'service', 'entrypoint']);
      return { ...own, service: previewWorker(own.service, names.prefix) };
    });
  }
  if (config.durable_objects) {
    // A binding with a `script_name` reaches another worker's objects, so it is refused.
    const { bindings = [] } = only(`${app} durable_objects`, config.durable_objects, ['bindings']);
    out.durable_objects = {
      bindings: bindings.map((b) => only(`${app} Durable Object`, b, ['name', 'class_name'])),
    };
  }
  if (config.migrations) out.migrations = config.migrations.map((m) => previewMigration(app, m));
  if (config.d1_databases) {
    if (!d1Id) throw new Error(`preview: ${app} binds D1 but no preview database id was given`);
    out.d1_databases = config.d1_databases.map((d) => ({
      ...only(
        `${app} D1`,
        d,
        ['binding'],
        ['database_name', 'database_id', 'preview_database_id', 'migrations_dir'],
      ),
      database_name: names.d1,
      database_id: d1Id,
      migrations_dir: path.join(built, 'migrations'),
    }));
  }
  if (config.r2_buckets) {
    out.r2_buckets = config.r2_buckets.map((b) => ({
      ...only(`${app} R2`, b, ['binding'], ['bucket_name', 'preview_bucket_name']),
      bucket_name: names.bucket,
    }));
  }
  if (config.unsafe) {
    const { bindings = [] } = only(`${app} unsafe`, config.unsafe, ['bindings']);
    out.unsafe = { bindings: bindings.map((binding) => previewLimiter(app, binding)) };
  }
  if (config.vars) out.vars = { ...config.vars };
  if (app === 'api') {
    // A preview sends no email: sign-in codes land in its outbox (docs/specs/014-identity/auth-and-guest-access.md
    // "Previews"), so the send_email binding is left behind.
    out.vars = {
      ...out.vars,
      AI_ALLOWED_ORIGINS: names.origin,
      APP_BASE_URL: names.origin,
      EMAIL_OUTBOX: '1',
    };
  }
  if (app === 'router') {
    out.vars = { ...out.vars, DEPLOY_ENV: 'preview' };
    out.routes = [{ pattern: names.host, custom_domain: true }];
  }
  return out;
}
