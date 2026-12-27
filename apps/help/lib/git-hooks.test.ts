import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { hooksPathAction } from '../../../scripts/git-hooks/install.mjs';
import {
  NEAR_TESTS_MOST,
  READS_FILES,
  READS_ONLY,
  testsFor,
  testSteps,
} from '../../../scripts/git-hooks/near-tests.mjs';
import {
  prePushPlan,
  pushedCommits,
  secretScanStep,
  withoutGitsOwn,
} from '../../../scripts/git-hooks/pre-push.mjs';

// The pre-push hook (docs/specs/003-system-architecture/testing.md "Before a push") checks what a push changes, and
// runs the tests nearest to it. It lives with the other repo-wide guards because scripts/ belongs to no workspace.
const labels = (files: string[], tests: string[] = []) =>
  prePushPlan(files, tests).map((s) => s.label);

describe('prePushPlan', () => {
  it('plans nothing when nothing changed', () => {
    expect(prePushPlan([], [])).toEqual([]);
  });

  it('checks formatting of only the changed files prettier formats', () => {
    const [format] = prePushPlan(
      ['apps/live/a.tsx', 'docs/b.md', '.github/workflows/c.yml', 'apps/live/d.png', 'e.mjs'],
      [],
    );
    expect(format!.args).toEqual([
      'exec',
      'prettier',
      '--check',
      'apps/live/a.tsx',
      'docs/b.md',
      '.github/workflows/c.yml',
    ]);
  });

  it('lints the affected workspaces and the scripts, checks every type, then runs the tests it was given', () => {
    expect(labels(['apps/live/a.png'], ['apps/live/a.test.ts', 'packages/ui/b.test.ts'])).toEqual([
      'lint',
      'lint of scripts',
      'typecheck',
      'tests of apps/live (1)',
      'tests of packages/ui (1)',
    ]);
  });

  it('runs every step through pnpm', () => {
    const steps = prePushPlan(['docs/x.md', 'apps/live/a.ts'], ['apps/live/a.test.ts']);
    expect(steps.map((s) => s.command)).toEqual(steps.map(() => 'pnpm'));
  });
});

describe('testsFor', () => {
  /** A repository of these files, by what each holds. */
  const near = (changed: string[], files: Record<string, string>) =>
    testsFor(changed, { files: Object.keys(files), read: (file) => files[file] ?? '' });
  const imports = (...from: string[]) => from.map((f) => `import { x } from '${f}';`).join('\n');
  const GUARD = "import { readFileSync } from 'node:fs';";

  it('runs the tests a change adds or edits, and those that import what it changes', () => {
    const { tests, left } = near(['apps/api/src/a.ts', 'apps/api/src/new.test.ts'], {
      'apps/api/src/a.ts': '',
      'apps/api/src/a.test.ts': imports('./a'),
      'apps/api/src/new.test.ts': '',
      'apps/api/src/routes/r.test.ts': imports('../a'),
      'apps/api/src/other.test.ts': imports('./other'),
    });
    expect(tests).toEqual([
      'apps/api/src/new.test.ts',
      'apps/api/src/a.test.ts',
      'apps/api/src/routes/r.test.ts',
    ]);
    expect(left).toBe(1);
  });

  it('goes one file further: a test of a list finds what one entry of it breaks', () => {
    const files = {
      'packages/verbs/src/guides/pdf.ts': '',
      'packages/verbs/src/guides/index.ts': "export { PDF } from './pdf';",
      'packages/verbs/src/catalogue.test.ts': imports('./guides'),
      'packages/verbs/src/server.ts': imports('./guides'),
      'packages/verbs/src/server.test.ts': imports('./server'),
    };
    expect(near(['packages/verbs/src/guides/pdf.ts'], files).tests).toEqual([
      'packages/verbs/src/catalogue.test.ts',
    ]);
  });

  it('follows the alias of an app, an extension, a lazy import and a mock', () => {
    const files = {
      'apps/live/lib/a.ts': '',
      'apps/live/one.test.tsx': imports('@/lib/a'),
      'apps/live/two.test.ts': "const { x } = await import('./lib/a.js');",
      'apps/live/three.test.ts': "vi.mock('./lib/a', () => ({}));",
      'apps/live/four.test.ts': "import './lib/a.ts';",
      'apps/live/five.test.ts': imports('a', '@livedoc/a', './lib/ab'),
    };
    expect(near(['apps/live/lib/a.ts'], files).tests).toHaveLength(4);
  });

  it('runs every guard of a workspace the change touches, whatever it is that changed', () => {
    const files = {
      'apps/api/migrations/0200_a.sql': '',
      'apps/api/src/auth/identity-schema.test.ts': GUARD,
      'apps/live/sizing-guard.test.ts':
        "import { sizingFaults } from '@livedoc/tailwind-config/sizing-guard';",
      'apps/live/a.css': '',
    };
    expect(near(['apps/api/migrations/0200_a.sql'], files).tests).toEqual([
      'apps/api/src/auth/identity-schema.test.ts',
    ]);
    expect(near(['apps/live/a.css'], files).tests).toEqual(['apps/live/sizing-guard.test.ts']);
  });

  it('leaves a workspace that only imports the changed one to CI', () => {
    const files = {
      'packages/document/src/a.ts': '',
      'apps/live/a.test.ts': imports('@livedoc/document'),
      'apps/live/guard.test.ts': GUARD,
    };
    expect(near(['packages/document/src/a.ts'], files)).toEqual({ tests: [], left: 2 });
  });

  it('counts a helper that reads one place as changed only when something there did', () => {
    const files = {
      'apps/api/src/test-sqlite-d1.ts': GUARD,
      'apps/api/src/db.test.ts': imports('./test-sqlite-d1'),
      'apps/api/src/a.ts': '',
      'apps/api/migrations/0200_a.sql': '',
    };
    expect(near(['apps/api/migrations/0200_a.sql'], files).tests).toEqual([
      'apps/api/src/db.test.ts',
    ]);
    expect(near(['apps/api/src/a.ts'], files).tests).toEqual([]);
  });

  it('runs every test of a workspace that watches the others, whatever changed', () => {
    const files = {
      'docs/README.md': '',
      'apps/api/src/a.ts': '',
      'apps/help/lib/links.test.ts': '',
      'apps/telemetry/app/metric-emitters.test.ts': imports('./emitter-scan'),
      'packages/source-ast/src/names.test.ts': '',
      'packages/ui/src/a.test.ts': '',
    };
    const watchers = [
      'apps/help/lib/links.test.ts',
      'apps/telemetry/app/metric-emitters.test.ts',
      'packages/source-ast/src/names.test.ts',
    ];
    expect(near(['docs/README.md'], files).tests).toEqual(watchers);
    expect(near(['apps/api/src/a.ts'], files).tests).toEqual(watchers);
    expect(near([], files)).toEqual({ tests: [], left: 4 });
  });

  it('runs a guard of any workspace that names a changed file', () => {
    const files = {
      'apps/live/office/save-status.ts': '',
      'apps/marketing/notices.test.ts': `${GUARD} read('../live/office/save-status.ts')`,
      'apps/marketing/other.test.ts': `${GUARD} read('../live/office/old-save-status.ts')`,
      'apps/marketing/no-guard.test.ts': "'/save-status.ts'",
    };
    expect(near(['apps/live/office/save-status.ts'], files).tests).toEqual([
      'apps/marketing/notices.test.ts',
    ]);
  });

  describe('of a change that very many tests are near to', () => {
    const many = (folder: string, count: number, text: string) =>
      Object.fromEntries(
        Array.from({ length: count }, (_, n) => [
          `${folder}/t${String(n).padStart(3, '0')}.test.ts`,
          text,
        ]),
      );

    it('stops at the most a push runs, and says how many it leaves', () => {
      const { tests, left } = near(['apps/api/src/types.ts'], {
        'apps/api/src/types.ts': '',
        ...many('apps/api/src', NEAR_TESTS_MOST + 40, imports('./types')),
      });
      expect([tests.length, left]).toEqual([NEAR_TESTS_MOST, 40]);
    });

    it('takes the fewest imports first, then the nearest folder', () => {
      const { tests } = near(['apps/api/src/rooms/room.ts'], {
        'apps/api/src/rooms/room.ts': '',
        'apps/api/src/rooms/z.test.ts': imports('./room'),
        'apps/api/src/rooms/list.ts': imports('./room'),
        'apps/api/src/rooms/list.test.ts': imports('./list'),
        ...many('apps/api/src/far', NEAR_TESTS_MOST - 1, imports('../rooms/room')),
      });
      expect(tests[0]).toBe('apps/api/src/rooms/z.test.ts');
      expect(tests).toHaveLength(NEAR_TESTS_MOST);
      expect(tests).not.toContain('apps/api/src/rooms/list.test.ts');
    });

    it('gives each changed file its nearest test in turn, so one that all import crowds out none', () => {
      const { tests } = near(['packages/verbs/src/all.ts', 'packages/verbs/src/guides/pdf.ts'], {
        'packages/verbs/src/all.ts': '',
        ...many('packages/verbs/src', NEAR_TESTS_MOST * 2, imports('./all')),
        'packages/verbs/src/guides/pdf.ts': '',
        'packages/verbs/src/guides/index.ts': "export { PDF } from './pdf';",
        'packages/verbs/src/catalogue.test.ts': imports('./guides'),
      });
      expect(tests.indexOf('packages/verbs/src/catalogue.test.ts')).toBe(1);
      expect(tests).toHaveLength(NEAR_TESTS_MOST);
    });

    it('never leaves out a test of the change itself, or a guard', () => {
      const own = many('apps/api/src/own', NEAR_TESTS_MOST + 5, '');
      const guards = many('apps/api/src/guards', 3, GUARD);
      const { tests } = near(Object.keys(own), { ...own, ...guards });
      expect(tests).toHaveLength(NEAR_TESTS_MOST + 8);
    });
  });
});

describe('testSteps', () => {
  it('runs the tests of each workspace by themselves, named from there', () => {
    expect(
      testSteps(['apps/live/a.test.ts', 'packages/ui/b.test.tsx', 'apps/live/c.test.ts']),
    ).toEqual([
      {
        label: 'tests of apps/live (2)',
        command: 'pnpm',
        args: ['--dir', 'apps/live', 'exec', 'vitest', 'run', 'a.test.ts', 'c.test.ts'],
      },
      {
        label: 'tests of packages/ui (1)',
        command: 'pnpm',
        args: ['--dir', 'packages/ui', 'exec', 'vitest', 'run', 'b.test.tsx'],
      },
    ]);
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
  const reads = (line: string) => READS_FILES.test(line);

  it('knows a file that reads files, or starts a program that may', () => {
    expect(reads("import { readFileSync } from 'node:fs';")).toBe(true);
    expect(reads("import { readFile } from 'fs/promises';")).toBe(true);
    expect(reads("import { execFileSync } from 'node:child_process';")).toBe(true);
    expect(reads("const pages = import.meta.glob('./**/*.mdx');")).toBe(true);
    expect(reads("import { sizingFaults } from '@livedoc/tailwind-config/sizing-guard';")).toBe(
      true,
    );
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

describe('pushedCommits', () => {
  const ZERO = '0'.repeat(40);
  const [ONE, FOUR] = ['1'.repeat(40), '4'.repeat(40)];

  it('reads what each branch gets, and nothing from before for a new one', () => {
    expect(pushedCommits(`refs/heads/a ${ONE} refs/heads/a ${ZERO}\n`)).toEqual([
      { sha: ONE, before: null },
    ]);
  });

  it('reads where a branch stood before', () => {
    expect(pushedCommits(`refs/heads/a ${ONE} refs/heads/a ${FOUR}`)).toEqual([
      { sha: ONE, before: FOUR },
    ]);
  });

  it('reads what lands on a branch, however the push names it', () => {
    // `git push origin HEAD`, and a push of a bare sha.
    const input = ['HEAD', FOUR].map((local) => `${local} ${FOUR} refs/heads/a ${ZERO}`).join('\n');
    expect(pushedCommits(input).map(({ sha }) => sha)).toEqual([FOUR, FOUR]);
  });

  it('skips deletions and tags', () => {
    const input = [
      `(delete) ${ZERO} refs/heads/gone ${'2'.repeat(40)}`,
      `refs/tags/v1 ${'3'.repeat(40)} refs/tags/v1 ${ZERO}`,
      '',
    ].join('\n');
    expect(pushedCommits(input)).toEqual([]);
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
