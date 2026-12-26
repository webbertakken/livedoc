// What a pull request's preview is deployed from (docs/specs/016-platform/preview-deployments.md "Built without a
// key"): the pull request's own run packs it, and the workflow of main deploys it, as a stranger's files.
//
//   node scripts/preview-build.mjs <folder>      pack the preview's build, after `pnpm build`
//
//   <folder>/<app>/wrangler.toml                 the app's config, read as data
//   <folder>/<app>/worker/                       its bundled worker, for an app that has one
//   <folder>/<app>/assets/                       its static files
//   <folder>/api/migrations/                     the D1 migrations

import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'smol-toml';
import { PREVIEW_APPS, configOf, workerEntry } from './preview-config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = 'wrangler.toml';
const PARTS = [CONFIG, 'worker', 'assets', 'migrations'];

/** Packs the build of every app a preview runs. @param {string} folder */
function pack(folder) {
  const target = path.resolve(folder);
  for (const app of PREVIEW_APPS) {
    const { dir, source: production } = configOf(app);
    const source = path.join(ROOT, 'apps', dir);
    const built = path.join(target, app);
    const config = parse(readFileSync(path.join(source, production), 'utf8'));
    mkdirSync(built, { recursive: true });
    cpSync(path.join(source, production), path.join(built, CONFIG));
    if (config.main) {
      const worker = path.join(built, 'worker');
      const { status } = spawnSync(
        'pnpm',
        [
          'exec',
          'wrangler',
          'deploy',
          '--config',
          production,
          '--dry-run',
          '--env=',
          '--outdir',
          worker,
        ],
        { cwd: source, stdio: 'inherit' },
      );
      if (status !== 0) throw new Error(`preview: bundling ${app} failed`);
      const entry = workerEntry(built, config);
      if (!existsSync(entry)) throw new Error(`preview: bundling ${app} made no ${entry}`);
      rmSync(path.join(worker, 'README.md'), { force: true });
    }
    // After the bundle: the api's assets are made by its own build command.
    if (config.assets) {
      cpSync(path.join(source, config.assets.directory), path.join(built, 'assets'), {
        recursive: true,
      });
    }
    const migrations = config.d1_databases?.[0]?.migrations_dir;
    if (migrations) {
      cpSync(path.join(source, migrations), path.join(built, 'migrations'), { recursive: true });
    }
    console.log(`[preview] packed ${app}`);
  }
}

/** Every entry under a folder that is neither a plain file nor a folder: a link reaches out of the build. */
function strangeEntries(folder) {
  return readdirSync(folder).flatMap((name) => {
    const entry = path.join(folder, name);
    const stat = lstatSync(entry);
    if (stat.isDirectory()) return strangeEntries(entry);
    return stat.isFile() ? [] : [entry];
  });
}

/**
 * A preview's build, checked before anything of it is deployed: the seven workers and their known parts, all plain files.
 * @param {string} folder
 * @returns {Map<string, { built: string, config: Record<string, any> }>} each app's folder and its parsed config
 */
export function readBuild(folder) {
  const root = path.resolve(folder);
  const apps = readdirSync(root);
  const parts = apps.flatMap((app) =>
    lstatSync(path.join(root, app)).isDirectory()
      ? readdirSync(path.join(root, app)).map((part) => ({ app, part }))
      : [{ app, part: '' }],
  );
  const strange = [
    ...parts
      .filter(({ app, part }) => !PREVIEW_APPS.includes(app) || !PARTS.includes(part))
      .map(({ app, part }) => path.join(app, part)),
    ...strangeEntries(root).map((entry) => path.relative(root, entry)),
  ];
  if (strange.length > 0) {
    throw new Error(`preview: the build holds what no preview has: ${strange.join(', ')}`);
  }
  return new Map(
    PREVIEW_APPS.map((app) => {
      const built = path.join(root, app);
      return [app, { built, config: parse(readFileSync(path.join(built, CONFIG), 'utf8')) }];
    }),
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [folder] = process.argv.slice(2);
  if (!folder) throw new Error('usage: node scripts/preview-build.mjs <folder>');
  pack(folder);
}
