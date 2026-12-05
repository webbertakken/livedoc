import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Card tables are gone (docs/specs/029-sheets/sheet.md "Card tables"): no page a person reads offers cards as rows
// kept in step with a sheet. This guard reads the marketing site, the help centre and the editor's source (tests
// aside) and fails on copy that offers one again.

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const SURFACES = ['apps/marketing', 'apps/help/app', 'apps/live/components', 'apps/live/lib'];
const OFFERS = /card tables?\b|cards as rows|linked both ways/i;

const isTest = (path: string) =>
  /\.(test|spec)\.[cm]?[jt]sx?$/.test(path) || path.includes('/e2e/');

function offending(): string[] {
  const files = execFileSync('git', ['ls-files', ...SURFACES], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((path) => /\.(tsx?|mdx?)$/.test(path) && !isTest(path));
  return files.filter((path) => OFFERS.test(readFileSync(join(ROOT, path), 'utf8')));
}

describe('card tables gone', () => {
  it('leaves no copy offering cards as rows kept in step', () => {
    expect(offending()).toEqual([]);
  });
});
