import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Pages mode is removed (docs/specs/034-text-documents/migration.md "Pages mode removed"): its names, routes, agent
// verbs, telemetry and specs stay gone. This guard fails on a returning reference in a tracked file under the code roots.
//
// Outside its reach, on purpose: `docs/` (specs may tell the history), tests (which may name what is gone to prove it
// gone), CHANGELOG files, applied migrations, and what the removal itself keeps until plan 0032 Phase 7 or for good:
// the Pages migration and its backup, the retired preference keys, the old addresses' redirects, and the telemetry
// dashboard's list of retired events with their explanations.

// Spelled in pieces, so this file does not trip itself.
const NAMES = [
  ['Pages', 'Mode'],
  ['Pages', 'Tour'],
  ['pages', '-tour'],
  ['Logo', 'Kit'],
  ['change', '_pages'],
  ['write', '_article'],
  ['/illus', 'trate'],
  ['Leave', 'Pages'],
  ['Article', 'Editor'],
  ['Page', 'Contents'],
  ['Wireframe', 'Page'],
  ['Mirror', 'WhileDrawing'],
].map((parts) => parts.join(''));

// The removed Pages specs; migration.md "Pages mode removed" is their one record.
const SPECS = [
  'pages-mode',
  'logo-pages',
  'wireframe-pages',
  'article-pages',
  'pages-tour',
  'pages-for',
].map((name) => `${name}${name === 'pages-for' ? '-agents' : ''}.md`);
// Docs that may name them: the record itself, and plans and research, which tell history.
const DOC_ROOTS = ['docs/specs', 'docs/development', 'docs/operations'];

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const CODE_ROOTS = ['apps', 'packages', '.github', 'scripts'];
const SELF = 'packages/source-ast/src/pages-mode-gone.test.ts';
const RETIRED_EVENTS = 'apps/telemetry/app/retired-pages-events.ts';

const BINARY =
  /\.(png|jpe?g|gif|webp|avif|ico|svgz|woff2?|ttf|otf|wasm|onnx|bin|pdf|zip|gz|mp4|webm)$/i;

const KEPT = [
  /^apps\/api\/migrations\//,
  /^apps\/api\/src\/pages-migration\//,
  /^apps\/api\/scripts\/pages-migration/,
  /^packages\/text-documents\/src\/migration\//,
  /^packages\/api-schema\/src\/legacy-preferences\.ts$/,
  /^apps\/router\/src\/legacy-editor-route\.ts$/,
  /^apps\/telemetry\/app\/(retired-pages-events|retired-events|event-explanations)\.ts$/,
];

function exempt(path: string): boolean {
  if (path === SELF || BINARY.test(path)) return true;
  const name = posix.basename(path);
  if (/^changelog/i.test(name) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(name)) return true;
  if (/(^|\/)e2e\//.test(path)) return true;
  return KEPT.some((re) => re.test(path));
}

function trackedFiles(): string[] {
  const out = execFileSync('git', ['ls-files', '-z', '--', ...CODE_ROOTS], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return out.split('\0').filter((path) => path !== '' && !exempt(path));
}

const read = (path: string) => {
  try {
    return readFileSync(join(ROOT, path), 'utf8');
  } catch {
    return '';
  }
};

// Every event Pages mode sent, as `category|action|type`.
const retired = new Set(
  [...read(RETIRED_EVENTS).matchAll(/'([A-Za-z]+\|[A-Za-z]+\|[A-Za-z0-9]+)'/g)].map((m) => m[1]!),
);
const TRACK = /\btrack\(\s*'([A-Za-z]+)',\s*'([A-Za-z]+)',\s*'([A-Za-z0-9]+)'/g;

describe('Pages mode, removed', () => {
  const files = trackedFiles();

  it('reads the retired events it guards', () => {
    expect(retired.size).toBeGreaterThan(150);
    expect(retired.has(['Editor', 'Changed', ['Mode', 'Pages'].join('')].join('|'))).toBe(true);
  });

  it('is named by no file under the code roots', () => {
    const hits = files.flatMap((path) => {
      const text = read(path);
      return NAMES.filter((name) => path.includes(name) || text.includes(name)).map(
        (name) => `${path}: ${name}`,
      );
    });
    expect(hits).toEqual([]);
  });

  it('is linked by no code and no spec', () => {
    const docs = execFileSync('git', ['ls-files', '-z', '--', ...DOC_ROOTS], {
      cwd: ROOT,
      encoding: 'utf8',
    })
      .split('\0')
      .filter((path) => path.endsWith('.md'));
    const hits = [...files, ...docs].flatMap((path) => {
      const text = read(path);
      return SPECS.filter((spec) => text.includes(spec)).map((spec) => `${path}: ${spec}`);
    });
    expect(hits).toEqual([]);
  });

  it('sends none of its events', () => {
    const sends = files.flatMap((path) =>
      [...read(path).matchAll(TRACK)]
        .map((m) => `${m[1]}|${m[2]}|${m[3]}`)
        .filter((key) => retired.has(key))
        .map((key) => `${path}: ${key}`),
    );
    expect(sends).toEqual([]);
  });
});
