import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// The package npm publishes, as build.mjs writes it (docs/specs/015-api/cli.md,
// "Supply chain", CLI2, CLI31, CLI54): built afresh into a temporary directory, never a stale dist.

// The most the unpacked package may weigh (CLI54): the wasm and fonts take about 3.5 MB, the bundle the rest.
const CLI_PACKAGE_MAX_BYTES = 12 * 1024 * 1024;
// The most the bundle may weigh (CLI54): 7.2 MiB measured with the bake a sync makes, the certificate libraries left
// out; 8.3 MiB once `pdf view` reads a PDF past the server's cap with the whole engine here (2026-12-21, +0.4 MiB).
// 8.6 MiB with the Fontsource 6 face tables, which cover 17,000 more Chinese and 5,500 more Korean characters, and
// 8.2 MiB without zod's other languages (2026-12-29). The headroom is a warning before the package's own limit, never a target. Safe range: 7.5 to 9 MiB.
const CLI_BUNDLE_MAX_BYTES = 8.5 * 1024 * 1024;
const BUILD_TIMEOUT_MS = 60_000;

const build = join(dirname(fileURLToPath(import.meta.url)), 'build.mjs');
let out = '';

beforeAll(async () => {
  out = await mkdtemp(join(tmpdir(), 'livedoc-cli-build-'));
  await promisify(execFile)(process.execPath, [build, '--out', out]);
}, BUILD_TIMEOUT_MS);

afterAll(() => rm(out, { recursive: true, force: true }));

const manifest = async () =>
  JSON.parse(await readFile(join(out, 'package.json'), 'utf8')) as {
    bin: Record<string, string>;
    files: string[];
    dependencies: Record<string, string>;
    engines: { node: string };
  };

describe('the built CLI package', () => {
  it('is one executable ESM file for Node 22 and later', async () => {
    const pkg = await manifest();
    const bundle = await readFile(join(out, pkg.bin.livedoc), 'utf8');
    expect(pkg.bin).toEqual({ livedoc: 'livedoc.mjs' });
    expect(bundle.startsWith('#!/usr/bin/env node\n')).toBe(true);
    expect(bundle).toMatch(/^import /m);
    expect((await stat(join(out, 'livedoc.mjs'))).mode & 0o111).toBe(0o111);
    expect(pkg.engines.node).toBe('>=22');
  });

  it('gives a bundled CommonJS module a require to load a Node built-in with', async () => {
    const bundle = await readFile(join(out, 'livedoc.mjs'), 'utf8');
    // A bundled CommonJS module asks for Node built-ins alone; an ES module has no require of its own.
    for (const [, asked] of bundle.matchAll(/__require\("([^"]+)"\)/g))
      expect(asked).toMatch(/^node:/);
    const { stdout } = await promisify(execFile)(process.execPath, [
      '--input-type=module',
      '-e',
      `${bundle.split('\n')[1]}\nconsole.log(typeof require('node:crypto').webcrypto);`,
    ]);
    expect(stdout.trim()).toBe('object');
  });

  it('reads Brotli with Node’s own decoder, never the JavaScript one a browser needs', async () => {
    const bundle = await readFile(join(out, 'livedoc.mjs'), 'utf8');
    expect(bundle).toContain('brotliDecompressSync(');
    expect(bundle).not.toContain('brotli/dec/');
  });

  it('ships exactly its allowlist: the bundle, the wasm, the fonts, the licences and the README', async () => {
    const pkg = await manifest();
    expect([...pkg.files, 'package.json'].sort()).toEqual((await readdir(out)).sort());
    expect(pkg.files).toEqual(
      expect.arrayContaining([
        'resvg.wasm',
        'harfbuzz.wasm',
        'Inter-Regular.ttf',
        'Inter-Bold.otf',
        'Inter-OFL.txt',
      ]),
    );
  });

  it(`keeps its bundle within CLI_BUNDLE_MAX_BYTES (${CLI_BUNDLE_MAX_BYTES})`, async () => {
    expect((await stat(join(out, 'livedoc.mjs'))).size).toBeLessThanOrEqual(CLI_BUNDLE_MAX_BYTES);
  });

  // The CLI never signs (CLI54): the certificate libraries under the PDF writer's signing are a stub, never bundled.
  it('leaves pkijs and asn1js out, a stub in their place', async () => {
    const bundle = await readFile(join(out, 'livedoc.mjs'), 'utf8');
    const notices = await readFile(join(out, 'THIRD_PARTY_LICENSES'), 'utf8');
    for (const library of ['pkijs', 'asn1js']) {
      expect(bundle).not.toMatch(new RegExp(`node_modules/\\.pnpm/${library}@`));
      expect(notices).not.toMatch(new RegExp(`^${library} `, 'm'));
    }
    expect(bundle).toContain('scripts/signing-stub.mjs');
    // A bundled package is named by its path, as the stub is: a library that returned would be seen.
    expect(bundle).toMatch(/node_modules\/\.pnpm\/pako@/);
  });

  // The CLI speaks English (CLI54): zod's error messages in sixty-odd other languages are a stub.
  it('leaves every language of zod but English out', async () => {
    const bundle = await readFile(join(out, 'livedoc.mjs'), 'utf8');
    const languages = bundle.match(/(?<=\/zod\/v4\/locales\/)[\w-]+(?=\.js$)/gm);
    expect(new Set(languages)).toEqual(new Set(['en']));
    expect(bundle).toContain('scripts/one-language-stub.mjs');
  });

  // Redacting a PDF and removing what it hides are a person's acts (CLI54): the CLI carries neither's code.
  it('leaves redacting and removing hidden information out, a stub in their place', async () => {
    const bundle = await readFile(join(out, 'livedoc.mjs'), 'utf8');
    for (const module of ['apply-redactions', 'remove-hidden'])
      expect(bundle).not.toContain(`pdf-documents/src/engine/${module}.ts`);
    expect(bundle).toContain('scripts/person-only-stub.mjs');
    // A module of the engine is named by its path, as the stub is: one that returned would be seen.
    expect(bundle).toContain('pdf-documents/src/engine/engine.ts');
  });

  // The CLI reads a PDF on a person's own machine (CLI54): what a server counts of a file first is not its to carry.
  it("leaves the server's engine and its count of what a file asks for out", async () => {
    const bundle = await readFile(join(out, 'livedoc.mjs'), 'utf8');
    for (const module of ['engine/server-engine.ts', 'file-asks/'])
      expect(bundle).not.toContain(`pdf-documents/src/${module}`);
  });

  // CLI54: the reader is the package's one dependency, pinned to the editor's version, its binary never bundled.
  it('depends on the reader the editor pins, and bundles none of it', async () => {
    const pdf = JSON.parse(
      await readFile(join(dirname(build), '../../../packages/pdf-documents/package.json'), 'utf8'),
    ) as { dependencies: Record<string, string> };
    expect((await manifest()).dependencies).toEqual({
      '@embedpdf/pdfium': pdf.dependencies['@embedpdf/pdfium'],
    });
    const bundle = await readFile(join(out, 'livedoc.mjs'), 'utf8');
    expect(bundle).not.toMatch(/node_modules\/\.pnpm\/@embedpdf\+pdfium@/);
    expect(bundle).not.toMatch(/from ["']@embedpdf\/pdfium["']/);
    expect(bundle).toMatch(/import\(["']@embedpdf\/pdfium["']\)/);
  });

  // CLI54: only a bake that holds an edited text box starts the reader; every other command runs without it.
  it('runs where the reader is not installed', async () => {
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [join(out, 'livedoc.mjs'), '--version'],
      {
        cwd: out,
      },
    );
    expect(stdout.trim()).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it(`weighs at most CLI_PACKAGE_MAX_BYTES (${CLI_PACKAGE_MAX_BYTES}) unpacked`, async () => {
    const names = await readdir(out);
    const sizes = await Promise.all(names.map(async (name) => (await stat(join(out, name))).size));
    expect(names).toContain('livedoc.mjs');
    const unpacked = sizes.reduce((sum, size) => sum + size, 0);
    expect(unpacked).toBeLessThanOrEqual(CLI_PACKAGE_MAX_BYTES);
  });
});
