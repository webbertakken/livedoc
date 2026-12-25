import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// No version younger than three days enters pnpm-lock.yaml (docs/specs/033-information-security/README.md
// "The age of a package"). pnpm holds it, also over a lock file that is already written; this holds pnpm to it.
const settings = readFileSync(resolve(import.meta.dirname, '../../../pnpm-workspace.yaml'), 'utf8');

/** What stands under `minimumReleaseAgeExclude` and is not one exact version, `- name@1.2.3`. */
function openExceptions(yaml: string): string[] {
  const [, list = ''] = /^minimumReleaseAgeExclude:(.*(?:\n(?:[ \t#-].*)?)*)/m.exec(yaml) ?? [];
  const exact = /^- (['"]?)(@[\w.-]+\/)?[\w.-]+@\d+\.\d+\.\d+(-[\w.-]+)?\1$/;
  return list
    .split('\n')
    .map((line) => line.replace(/(^|\s)#.*/, '').trim())
    .filter((line) => line !== '' && !exact.test(line));
}

describe('the age of a package', () => {
  it('holds back every version younger than three days', () => {
    expect(settings).toMatch(/^minimumReleaseAge: 4320$/m);
  });

  it('fails on a young version, never listing it as an exception by itself', () => {
    expect(settings).toMatch(/^minimumReleaseAgeStrict: true$/m);
  });

  it('names one exact version in each exception', () => {
    expect(openExceptions(settings)).toEqual([]);
  });

  it.each(['[pkg]', '\n  - pkg', "\n- '@scope/*'", '\n  - pkg@^1.2.3', '\n  - pkg@1.2.3 || 1.2.4'])(
    'refuses an exception that leaves the version open: %j',
    (list) => {
      expect(
        openExceptions(`minimumReleaseAgeExclude: ${list}\nminimumReleaseAge: 1`),
      ).toHaveLength(1);
    },
  );

  it('lets in one exact version', () => {
    const list = "\n  # The advisory it fixes.\n  - pkg@1.2.3\n  - '@scope/pkg@1.2.3-rc.1'\n";

    expect(openExceptions(`minimumReleaseAgeExclude:${list}\nminimumReleaseAge: 1`)).toEqual([]);
  });
});
