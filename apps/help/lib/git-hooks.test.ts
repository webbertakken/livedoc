import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { hooksPathAction } from '../../../scripts/git-hooks/install.mjs';
import {
  prePushPlan,
  pushedShas,
  secretScanStep,
  withoutGitsOwn,
} from '../../../scripts/git-hooks/pre-push.mjs';
import {
  READS_FILES,
  READS_ONLY,
  reachedTestsStep,
  relatedFiles,
} from '../../../scripts/git-hooks/reached-tests.mjs';

// The pre-push hook (docs/specs/003-system-architecture/testing.md "Before a push") checks what a push changes, and
// runs the tests that reach it. It lives with the other repo-wide guards because scripts/ belongs to no workspace.
const LIVE = { name: '@livedoc/live', path: 'apps/live' };
const HELP = { name: '@livedoc/help', path: 'apps/help' };
const READERS = ['apps/live/look.test.ts', 'packages/tailwind-config/src/sizing-guard.ts'];
const plan = (changed: string[], affected = [LIVE]) =>
  prePushPlan(changed, { affected, readers: READERS, help: HELP });
const labels = (files: string[], affected = [LIVE]) => plan(files, affected).map((s) => s.label);

describe('prePushPlan', () => {
  it('plans nothing when nothing changed', () => {
    expect(plan([])).toEqual([]);
  });

  it('checks formatting of only the changed files prettier formats', () => {
    const [format] = plan([
      'apps/live/a.tsx',
      'docs/b.md',
      '.github/workflows/c.yml',
      'apps/live/d.png',
      'e.mjs',
    ]);
    expect(format!.args).toEqual([
      'exec',
      'prettier',
      '--check',
      'apps/live/a.tsx',
      'docs/b.md',
      '.github/workflows/c.yml',
    ]);
  });

  it('lints the affected workspaces, checks every type, then runs the tests each workspace has for it', () => {
    const steps = plan(['apps/live/a.png'], [LIVE, { name: '@livedoc/ui', path: 'packages/ui' }]);
    expect(steps.map((s) => s.args.slice(0, 5).join(' '))).toEqual([
      'exec turbo run lint --affected',
      'typecheck',
      '--dir apps/live exec vitest related',
      '--dir packages/ui exec vitest related',
    ]);
  });

  it('runs the help guards when a file outside apps/ and packages/ changed, once', () => {
    expect(labels(['docs/README.md'])).toContain('tests of apps/help');
    expect(labels(['README.md'], [LIVE, HELP]).filter((l) => l === 'tests of apps/help')).toEqual([
      'tests of apps/help',
    ]);
    expect(labels(['apps/live/a.ts', 'packages/ui/b.ts'])).not.toContain('tests of apps/help');
  });

  it('runs every step through pnpm', () => {
    const steps = plan(['docs/x.md', 'apps/live/a.ts']);
    expect(steps.map((s) => s.command)).toEqual(steps.map(() => 'pnpm'));
  });
});

describe('relatedFiles', () => {
  it('names the changed files and every file that reads files, from the workspace', () => {
    expect(relatedFiles('apps/live', ['apps/live/a.ts', 'packages/ui/b.ts'], READERS)).toEqual([
      'a.ts',
      '../../packages/ui/b.ts',
      'look.test.ts',
      '../../packages/tailwind-config/src/sizing-guard.ts',
    ]);
  });

  it('names a changed file that reads files once', () => {
    expect(relatedFiles('apps/live', ['apps/live/look.test.ts'], READERS)).toEqual([
      'look.test.ts',
      '../../packages/tailwind-config/src/sizing-guard.ts',
    ]);
  });

  it('names a helper that reads one place only when something there changed', () => {
    const database = 'apps/api/src/test-sqlite-d1.ts';
    expect(relatedFiles('apps/api', ['apps/api/src/a.ts'], [database])).toEqual(['src/a.ts']);
    expect(relatedFiles('apps/api', ['apps/api/migrations/0200_a.sql'], [database])).toEqual([
      'migrations/0200_a.sql',
      'src/test-sqlite-d1.ts',
    ]);
    expect(relatedFiles('apps/api', [database], [database])).toEqual(['src/test-sqlite-d1.ts']);
  });

  it("leaves out another workspace's manifest and test config, which would run the whole suite here", () => {
    const changed = [
      'package.json',
      'packages/ui/package.json',
      'packages/ui/vitest.config.ts',
      'apps/live/package.json',
      'apps/live/vitest.config.ts',
    ];
    expect(relatedFiles('apps/live', changed, [])).toEqual(['package.json', 'vitest.config.ts']);
  });
});

describe('reachedTestsStep', () => {
  it('asks Vitest for the tests that reach a file, and passes when none does', () => {
    expect(reachedTestsStep('apps/live', ['a.ts'])).toEqual({
      label: 'tests of apps/live',
      command: 'pnpm',
      args: [
        ...['--dir', 'apps/live', 'exec', 'vitest', 'related'],
        ...['--run', '--passWithNoTests', 'a.ts'],
      ],
    });
  });
});

describe('READS_ONLY', () => {
  it('names helpers and places that are there', () => {
    const missing = Object.entries(READS_ONLY)
      .flat()
      .filter((path) => !existsSync(fileURLToPath(new URL(`../../../${path}`, import.meta.url))));
    expect(missing).toEqual([]);
  });
});

describe('READS_FILES', () => {
  const reads = (line: string) => new RegExp(READS_FILES).test(line);

  it('knows a file that reads files, or starts a program that may', () => {
    expect(reads("import { readFileSync } from 'node:fs';")).toBe(true);
    expect(reads("import { readFile } from 'fs/promises';")).toBe(true);
    expect(reads("import { execFileSync } from 'node:child_process';")).toBe(true);
    expect(reads("const pages = import.meta.glob('./**/*.mdx');")).toBe(true);
  });

  it('leaves every other import alone', () => {
    expect(reads("import { join } from 'node:path';")).toBe(false);
    expect(reads("import { lines } from './fs-lines';")).toBe(false);
  });
});

describe('secretScanStep', () => {
  const BASE = 'a'.repeat(40);

  it('scans only the commits since the merge base, redacting what it finds', () => {
    expect(secretScanStep(BASE)).toMatchObject({
      label: 'secret scan',
      command: 'gitleaks',
      args: ['git', '--no-banner', '--redact', `--log-opts=${BASE}..HEAD`],
    });
  });

  it('is skippable where gitleaks is not installed, since CI scans every push', () => {
    expect(secretScanStep(BASE).optional).toBe(true);
  });
});

describe('withoutGitsOwn', () => {
  it('drops what git tells a hook about the repository, so a test that runs git asks about its own folder', () => {
    const env = { GIT_DIR: '/repo/.git', GIT_PREFIX: '', GIT_EDITOR: 'true', PATH: '/bin' };
    expect(withoutGitsOwn(env, ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_PREFIX'])).toEqual({
      GIT_EDITOR: 'true',
      PATH: '/bin',
    });
  });
});

describe('pushedShas', () => {
  const ZERO = '0'.repeat(40);

  it('reads the local sha of each pushed branch', () => {
    const input = `refs/heads/a ${'1'.repeat(40)} refs/heads/a ${ZERO}\n`;
    expect(pushedShas(input)).toEqual(['1'.repeat(40)]);
  });

  it('reads what lands on a branch, however the push names it', () => {
    // `git push origin HEAD`, and a push of a bare sha.
    const input = ['HEAD', '4'.repeat(40)]
      .map((local) => `${local} ${'4'.repeat(40)} refs/heads/a ${ZERO}`)
      .join('\n');
    expect(pushedShas(input)).toEqual(['4'.repeat(40), '4'.repeat(40)]);
  });

  it('skips deletions and tags', () => {
    const input = [
      `(delete) ${ZERO} refs/heads/gone ${'2'.repeat(40)}`,
      `refs/tags/v1 ${'3'.repeat(40)} refs/tags/v1 ${ZERO}`,
      '',
    ].join('\n');
    expect(pushedShas(input)).toEqual([]);
  });
});

describe('hooksPathAction', () => {
  it('skips on CI and outside a work tree', () => {
    expect(hooksPathAction({ ci: true, insideWorkTree: true, current: '' })).toBe('skip-ci');
    expect(hooksPathAction({ ci: false, insideWorkTree: false, current: '' })).toBe('skip-no-git');
  });

  it('sets the hooks path once, then leaves it', () => {
    expect(hooksPathAction({ ci: false, insideWorkTree: true, current: '' })).toBe('set');
    expect(hooksPathAction({ ci: false, insideWorkTree: true, current: '.husky' })).toBe('set');
    expect(hooksPathAction({ ci: false, insideWorkTree: true, current: '.githooks' })).toBe(
      'unchanged',
    );
  });
});
