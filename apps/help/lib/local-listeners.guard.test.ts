import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSourceFiles } from '@livedoc/source-ast';
import {
  isCallExpression,
  isIdentifier,
  isPropertyAccessExpression,
  isStringLiteral,
  type Node,
} from 'typescript/unstable/ast';
import { describe, expect, it } from 'vitest';

// docs/specs/003-system-architecture/e2e-smoke.md "Where the stack listens and what it serves": Node's `listen(port)`
// without an address takes every network card. This guard reads every source file of the repository that makes a
// server, so it lives beside the other repo-wide guards.

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const SOURCES = ['ts', 'tsx', 'mts', 'cts', 'js', 'mjs', 'cjs'].map((ext) => `*.${ext}`);
const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', 'localhost']);

/** Servers whose address is no literal, and what keeps it on this machine. */
const ADDRESS_ELSEWHERE: Record<string, string> = {
  'packages/sheets/oracle/google-consent-server.ts':
    'CONSENT_HOST, unless its own test names another',
};

/** Where a script serves HTTP through `scripts/loopback-server.mjs`, and what makes its own server. */
const SCRIPT_FOLDERS = /^(?:scripts|docs|apps\/[^/]+\/scripts)\//;
const OWN_SERVER: Record<string, string> = {
  'scripts/loopback-server.mjs': 'the shared server itself',
  'apps/live/scripts/throttled-proxy.mjs': 'passes bytes on to the stack and serves no file',
};

const THIS_FILE = 'apps/help/lib/local-listeners.guard.test.ts';

function serverSources(): string[] {
  return execFileSync('git', ['grep', '--untracked', '-l', 'createServer', '--', ...SOURCES], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .filter((file) => file !== '' && file !== THIS_FILE);
}

function namesLoopback(address: Node | undefined): boolean {
  if (!address) return false;
  if (isStringLiteral(address)) return LOOPBACK_ADDRESSES.has(address.text);
  return isIdentifier(address) && address.text === 'LOOPBACK_ADDRESS';
}

/** Every `….listen(…)` in the files whose second argument is no loopback address. */
function openListeners(root: string, files: string[]): string[] {
  const found: string[] = [];
  parseSourceFiles(files.map((file) => path.join(root, file))).forEach((source, i) => {
    const visit = (node: Node): void => {
      if (
        isCallExpression(node) &&
        isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === 'listen' &&
        !namesLoopback(node.arguments[1])
      )
        found.push(`${files[i]}: ${node.getText(source)}`);
      node.forEachChild(visit);
    };
    visit(source);
  });
  return found;
}

describe('the servers of this repository', () => {
  it('each listen on this machine alone', () => {
    const files = serverSources();
    expect(files).toContain('scripts/loopback-server.mjs');
    expect(
      openListeners(
        ROOT,
        files.filter((file) => !(file in ADDRESS_ELSEWHERE)),
      ),
    ).toEqual([]);
  });

  it('come from the shared loopback server in every script', () => {
    const own = serverSources().filter(
      (file) => SCRIPT_FOLDERS.test(file) && !(file in OWN_SERVER),
    );
    expect(own).toEqual([]);
  });

  it('are named as exceptions only while they exist', () => {
    const files = serverSources();
    for (const file of [...Object.keys(ADDRESS_ELSEWHERE), ...Object.keys(OWN_SERVER)])
      expect(files).toContain(file);
  });
});

describe('openListeners', () => {
  it.each([
    ['server.listen(4002)', false],
    ['server.listen(4002, () => {})', false],
    ["server.listen(4002, '0.0.0.0')", false],
    ['server.listen({ port: 4002 })', false],
    ["server.listen(4002, '127.0.0.1', () => {})", true],
    ["server.listen(0, 'localhost')", true],
    ['server.listen(4002, LOOPBACK_ADDRESS)', true],
  ])('reads %s', (code, closed) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'local-listeners-'));
    try {
      writeFileSync(path.join(dir, 'server.mjs'), `${code};\n`);
      expect(openListeners(dir, ['server.mjs'])).toEqual(closed ? [] : [`server.mjs: ${code}`]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
