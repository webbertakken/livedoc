import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// docs/specs/034-text-documents/parity-matrix.md "Tests": every row reads one of the matrix's statuses, a row left out
// names its ruling, a row built names its tests, and every test a row names exists. It reads the spec and the repo's
// files, so it lives beside the other repo-wide guards (pdf-parity-matrix.test.ts).

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const MATRIX = readFileSync(`${ROOT}docs/specs/034-text-documents/parity-matrix.md`, 'utf8');

/** Every table row of the matrix: its first cell and its status, the third. */
function rows(): { row: string; status: string }[] {
  return MATRIX.slice(0, MATRIX.indexOf('\n## Tests'))
    .split('\n')
    .filter(
      (line) => line.startsWith('| ') && !/^\| (Row|Status) /.test(line) && !/^\| -/.test(line),
    )
    .map((line) => {
      const cells = line.split('|').map((cell) => cell.trim());
      return { row: cells[1]!, status: cells[3]! };
    });
}

const TEST_FILE = /`([^`]+\.(?:test|spec)\.tsx?)`/g;
const testsOf = (status: string) => [...status.matchAll(TEST_FILE)].map((found) => found[1]!);

describe('the text document parity matrix', () => {
  it('holds its rows', () => {
    expect(rows().length).toBeGreaterThan(150);
  });

  it('gives every row one of its statuses', () => {
    const unnamed = rows().filter(
      ({ status }) => !/\b(built|specified|left out|either way)\b/.test(status),
    );
    expect(unnamed).toEqual([]);
  });

  it('names the ruling of every row left out', () => {
    const bare = rows().filter(({ status }) => /left out(?! \()/.test(status));
    expect(bare).toEqual([]);
  });

  it('names a test for every row built', () => {
    const untested = rows().filter(
      ({ status }) => /\bbuilt\b/.test(status) && testsOf(status).length === 0,
    );
    expect(untested).toEqual([]);
  });

  it('names only tests that exist', () => {
    const files = new Set(
      execFileSync('git', ['ls-files', 'apps', 'packages'], { cwd: ROOT, encoding: 'utf8' })
        .split('\n')
        .map((path) => basename(path)),
    );
    const missing = rows().flatMap(({ row, status }) =>
      testsOf(status)
        .filter((test) => !files.has(test))
        .map((test) => `${row}: ${test}`),
    );
    expect(missing).toEqual([]);
  });
});
