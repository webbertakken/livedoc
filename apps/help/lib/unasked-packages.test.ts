import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// A package comes in by an install that somebody asked for (docs/development/contributing.md "A package nobody
// installed"). CI has no Bun to try it with, so this holds the settings that make Bun fail.
const root = resolve(import.meta.dirname, '../../..');

/** The lines git finds, each as `path:line`. */
function linesOf(pattern: string, ...paths: string[]): string[] {
  const found = execFileSync('git', ['grep', '-hE', pattern, '--', ...paths], {
    cwd: root,
    encoding: 'utf8',
  });
  return found.split('\n').filter((line) => line !== '');
}

/** Starts whatever version is newest: no exact version, and not the installed one alone. */
const isNewest = (line: string): boolean => !/ --no(-install)? |@\d+\.\d+\.\d+/.test(line);

describe('a package nobody installed', () => {
  // Bun reads its settings from the folder it runs in alone: the root, and the one its script is started in.
  it.each(['.', 'apps/api'])('is an error to Bun in %s', (folder) => {
    const path = resolve(root, folder, 'bunfig.toml');

    expect(existsSync(path) ? readFileSync(path, 'utf8') : '').toMatch(
      /^\[install\]\nauto = "disable"$/m,
    );
  });

  it('is never fetched in its newest version by a workflow, a manifest or a shell script', () => {
    const paths = ['.github/workflows', '*package.json', '*.sh', '.husky'];
    const started = linesOf(
      '^[^#]*(\\b(npx|bunx|pnpm dlx|npm (i|install) (-g|--global)) |pnpm exec )',
      ...paths,
    );

    expect(started).not.toEqual([]);
    expect(started.filter((line) => !line.includes('pnpm exec ')).filter(isNewest)).toEqual([]);
  });

  it.each(['npx tsx a.ts', 'npm install -g npm@latest', 'pnpm dlx thing'])(
    'is the newest one in %s',
    (line) => {
      expect(isNewest(line)).toBe(true);
    },
  );
});
