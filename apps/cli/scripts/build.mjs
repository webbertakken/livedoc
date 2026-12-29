// The CLI as a publishable package (docs/specs/015-api/cli.md CLI1, CLI2): dist/livedoc.mjs, every
// workspace package and dependency bundled for Node 22 and later, beside the package.json npm publishes (named
// `@livedoc/cli` like the workspace; dist sits outside the workspace globs), the licence, the user README and the notices of every
// bundled package, read from esbuild's metafile; beside the bundle the PNG renderer's wasm and font (CLI31), which only a
// render reads, and the font's licence. A bundled package without a licence fails the build.

import { build } from 'esbuild';
import { chmod, copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { EMBEDDED_WORKS } from '../../../packages/licences/src/embedded-works.ts';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(app, '../..');
// `--out <dir>` writes the package elsewhere (the build test's temporary directory); dist by default.
const { values: args } = parseArgs({ options: { out: { type: 'string' } } });
const dist = resolve(args.out ?? join(app, 'dist'));
const outfile = join(dist, 'livedoc.mjs');

const result = await build({
  entryPoints: [join(app, 'src/bin.ts')],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  // Only what cli-publish.yml publishes is ours, and may tell Reflex (docs/specs/017-telemetry/reflex.md "The CLI").
  define: {
    'process.env.LIVEDOC_CLI_RELEASED': JSON.stringify(
      process.env.LIVEDOC_CLI_RELEASED === 'true' ? 'true' : 'false',
    ),
  },
  // bin.ts carries the shebang; esbuild keeps it on the first line. The notices travel in THIRD_PARTY_LICENSES.
  legalComments: 'none',
  // A bundled CommonJS module's `require` of a Node built-in needs a real `require` in an ES module; esbuild puts the
  // banner under the shebang.
  banner: {
    js: "import { createRequire as __cliRequire } from 'node:module'; const require = __cliRequire(import.meta.url);",
  },
  // Syntax shortened, lines and names kept, so a stack trace still reads (CLI54).
  minifySyntax: true,
  metafile: true,
  // Metafile paths are relative to this directory.
  absWorkingDir: app,
  logLevel: 'info',
  // The reader a sync's bake of an edited text box needs (files-print-and-sync.md "Repository sync"; CLI54): an npm
  // dependency of the package, its binary never bundled.
  external: ['@embedpdf/pdfium'],
  // The CLI never signs: pkijs and asn1js, the certificate libraries under the PDF writer's signing, are a stub
  // (CLI54).
  plugins: [
    {
      name: 'no-signing',
      setup(builder) {
        builder.onResolve({ filter: /^(pkijs|asn1js)$/ }, () => ({
          path: join(app, 'scripts/signing-stub.mjs'),
        }));
      },
    },
    // Node decompresses Brotli itself: the JavaScript decoder a browser needs for a PDF's WOFF2 faces, and its
    // dictionary, are a stub (CLI54).
    {
      name: 'native-brotli',
      setup(builder) {
        builder.onResolve({ filter: /^brotli\/decompress$/ }, () => ({
          path: join(app, 'scripts/brotli-stub.mjs'),
        }));
      },
    },
    // It speaks English, which zod loads by itself: zod's list of every other language is a stub (CLI54).
    {
      name: 'one-language',
      setup(builder) {
        builder.onResolve({ filter: /^\.\.\/locales\/index\.js$/ }, ({ importer }) =>
          /\/node_modules\/zod\//.test(importer)
            ? { path: join(app, 'scripts/one-language-stub.mjs') }
            : undefined,
        );
      },
    },
    // Nor does it redact a PDF or remove what one hides: a person's acts, which no agent runs (CLI54).
    {
      name: 'person-only',
      setup(builder) {
        builder.onResolve({ filter: /^\.\/(apply-redactions|remove-hidden)$/ }, () => ({
          path: join(app, 'scripts/person-only-stub.mjs'),
        }));
      },
    },
  ],
});
await chmod(outfile, 0o755);

// The PNG renderer's files, under the names the CLI reads them by (CLI31), and the shaper a PDF's bake sets a mark's
// words with, beside the bundle where harfbuzzjs looks for it (files-print-and-sync.md "Repository sync"); `from` is
// the name the licences table knows each by.
const requireHere = createRequire(import.meta.url);
const requirePdf = createRequire(join(repo, 'packages/pdf-documents/package.json'));
const fonts = join(repo, 'packages/render-png/fonts');
const ASSETS = [
  { from: requireHere.resolve('@resvg/resvg-wasm/index_bg.wasm'), to: 'resvg.wasm' },
  { from: join(fonts, 'Inter-Regular.ttf'), to: 'Inter-Regular.ttf' },
  { from: join(fonts, 'Inter-Bold.otf'), to: 'Inter-Bold.otf' },
  { from: join(fonts, 'Inter-OFL.txt'), to: 'Inter-OFL.txt' },
  { from: requirePdf.resolve('harfbuzzjs/dist/harfbuzz.wasm'), to: 'harfbuzz.wasm' },
];
for (const { from, to } of ASSETS) await copyFile(from, join(dist, to));
const assetNames = ASSETS.map(({ from }) => from.split('/').at(-1));

// The package directory holding a bundled file: the nearest node_modules/<name> or node_modules/@scope/<name>.
function packageDirOf(input) {
  const parts = input.split('/');
  const at = parts.lastIndexOf('node_modules');
  if (at === -1) return null;
  const length = parts[at + 1]?.startsWith('@') ? 3 : 2;
  return resolve(app, parts.slice(0, at + length).join('/'));
}

const LICENCE_FILE = /^(licen[cs]e|copying|notice)(\.|$)/i;

async function noticeOf(dir) {
  const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
  const licence = typeof pkg.license === 'string' ? pkg.license : pkg.license?.type;
  if (!licence)
    throw new Error(`[cli-build] ${pkg.name} declares no licence (${relative(repo, dir)})`);
  const files = (await readdir(dir)).filter((name) => LICENCE_FILE.test(name)).sort();
  const texts = await Promise.all(files.map((name) => readFile(join(dir, name), 'utf8')));
  return { name: pkg.name, version: pkg.version, licence, text: texts.join('\n\n').trim() };
}

const dirs = [
  ...new Set(Object.keys(result.metafile.inputs).map(packageDirOf).filter(Boolean)),
].sort();
const notices = (await Promise.all(dirs.map(noticeOf))).sort((a, b) =>
  a.name.localeCompare(b.name),
);
// Third-party material vendored into our own source (Lucide and Feather geometry, ...): the licences page's table,
// matched on the repo paths the bundle took in.
const inputs = new Set(
  Object.keys(result.metafile.inputs).map((input) => relative(repo, resolve(app, input))),
);
const licences = join(repo, 'packages/licences');
const embedded = await Promise.all(
  EMBEDDED_WORKS.filter((w) =>
    'sources' in w.trigger
      ? w.trigger.sources.some((s) => inputs.has(s))
      : assetNames.some((name) => w.trigger.assets.test(name)),
  ).map(async (w) => ({
    name: `${w.name} (${w.carrier})`,
    version: w.version,
    licence: w.licence,
    text: (await Promise.all(w.texts.map((t) => readFile(join(licences, 'texts', t.file), 'utf8'))))
      .join('\n\n')
      .trim(),
  })),
);
notices.push(...embedded);
const rule = '-'.repeat(78);
await writeFile(
  join(dist, 'THIRD_PARTY_LICENSES'),
  [
    'The LiveDoc CLI bundles the following open-source packages. Their licences ask for these notices to travel with it.',
    ...notices.map(
      (n) =>
        `${rule}\n${n.name} ${n.version} (${n.licence})\n\n${n.text || `Licensed under ${n.licence}.`}`,
    ),
  ].join('\n\n') + '\n',
);

const source = JSON.parse(await readFile(join(app, 'package.json'), 'utf8'));
const readerVersion = JSON.parse(
  await readFile(join(repo, 'packages/pdf-documents/package.json'), 'utf8'),
).dependencies['@embedpdf/pdfium'];
if (!/^\d+\.\d+\.\d+$/.test(readerVersion))
  throw new Error(`[cli-build] @embedpdf/pdfium is not pinned: ${readerVersion}`);
await writeFile(
  join(dist, 'package.json'),
  `${JSON.stringify(
    {
      // Published under the workspace's own name, @livedoc/cli (CLI1); the command it installs is `livedoc`.
      name: source.name,
      version: source.version,
      description: 'Read, build, edit and discuss LiveDoc documents from the terminal.',
      license: 'MIT',
      type: 'module',
      bin: { livedoc: 'livedoc.mjs' },
      // The one dependency, pinned to the version the editor and the room run (CLI54).
      dependencies: { '@embedpdf/pdfium': readerVersion },
      files: [
        'livedoc.mjs',
        ...ASSETS.map(({ to }) => to),
        'README.md',
        'LICENSE',
        'THIRD_PARTY_LICENSES',
      ],
      engines: { node: '>=22' },
      homepage: 'https://docs.nu',
      repository: {
        type: 'git',
        url: 'git+https://github.com/webbertakken/livedoc.git',
        directory: 'apps/cli',
      },
      bugs: 'https://github.com/webbertakken/livedoc/issues',
      keywords: ['docs', 'documents', 'diagram', 'cli', 'agents', 'livedoc'],
    },
    null,
    2,
  )}\n`,
);
await mkdir(dist, { recursive: true });
await copyFile(join(repo, 'LICENSE'), join(dist, 'LICENSE'));
await copyFile(join(app, 'PACKAGE_README.md'), join(dist, 'README.md'));
console.info(
  `[cli-build] dist ready: livedoc ${source.version}, ${notices.length - embedded.length} bundled packages and ${embedded.length} embedded works noticed`,
);
