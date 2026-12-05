import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// docs/specs/029-sheets/parity-matrix.md "Tests": every row reads one of the matrix's statuses, a row left out names
// its ruling, a row built names its tests, every test a row names exists, and a shortcut row agrees with its row in
// keyboard-shortcuts.md. It reads the specs and the repo's files, so it lives beside the other repo-wide guards
// (text-document-parity-matrix.test.ts).

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const SPECS = `${ROOT}docs/specs/029-sheets/`;
const MATRIX = readFileSync(`${SPECS}parity-matrix.md`, 'utf8');
const SHORTCUTS = readFileSync(`${SPECS}keyboard-shortcuts.md`, 'utf8');

const cellsOf = (line: string) => line.split('|').map((cell) => cell.trim());
const tableLines = (text: string, header: string) =>
  text
    .split('\n')
    .filter(
      (line) => line.startsWith('| ') && !line.startsWith(`| ${header}`) && !/^\| -/.test(line),
    );

/** The matrix's rows (its section "The matrix"): area, item and status. */
function rows(): { area: string; item: string; status: string }[] {
  const start = MATRIX.indexOf('\n## The matrix');
  const section = MATRIX.slice(start, MATRIX.indexOf('\n## ', start + 1));
  return tableLines(section, 'Area').map((line) => {
    const [, area, item, status] = cellsOf(line);
    return { area: area!, item: item!, status: status! };
  });
}

/** An action's name as both specs write it: Google's words before its keys, "or" and "/" alike. */
const actionKey = (action: string) =>
  action
    .toLowerCase()
    .replace(/\(.*$/, '')
    .replace(/\s+or\s+/g, '/')
    .replace(/[^a-z0-9/]+/g, ' ')
    .trim();

/** keyboard-shortcuts.md's rows: each action's status, read as the matrix would. */
function shortcutStatuses(): Map<string, 'built' | 'planned' | 'left out'> {
  return new Map(
    tableLines(SHORTCUTS, 'Action').map((line) => {
      const [, action, , , , status] = cellsOf(line);
      const read = status!.startsWith('specified')
        ? 'planned'
        : status!.startsWith('left out')
          ? 'left out'
          : 'built';
      return [actionKey(action!), read] as const;
    }),
  );
}

const statusKind = (status: string) => /^(built|planned|gap|left out)\b/.exec(status)?.[1];
const TEST_FILE = /([\w.-]+\.(?:test|spec)\.tsx?)/g;
const testsOf = (status: string) => [...status.matchAll(TEST_FILE)].map((found) => found[1]!);

describe('the spreadsheet parity matrix', () => {
  it('holds its rows', () => {
    expect(rows().length).toBeGreaterThan(350);
  });

  it('gives every row one of its statuses', () => {
    expect(rows().filter(({ status }) => !statusKind(status))).toEqual([]);
  });

  it('names the ruling of every row left out', () => {
    expect(rows().filter(({ status }) => /^left out(?! \()/.test(status))).toEqual([]);
  });

  it('names a test for every row built', () => {
    expect(
      rows().filter(({ status }) => statusKind(status) === 'built' && !testsOf(status).length),
    ).toEqual([]);
  });

  it('names only tests that exist', () => {
    const files = new Set(
      execFileSync('git', ['ls-files', 'apps', 'packages'], { cwd: ROOT, encoding: 'utf8' })
        .split('\n')
        .map((path) => basename(path)),
    );
    const missing = rows().flatMap(({ item, status }) =>
      testsOf(status)
        .filter((test) => !files.has(test))
        .map((test) => `${item}: ${test}`),
    );
    expect(missing).toEqual([]);
  });

  it('agrees with keyboard-shortcuts.md on every shortcut row', () => {
    const shortcuts = shortcutStatuses();
    const disagreeing = rows()
      .filter(({ area }) => area.startsWith('Shortcut:'))
      .flatMap(({ item, status }) => {
        // Google's screen reader row is its help link before the keys: the row is the switch it names.
        const action = item.startsWith('_[Learn more') ? 'Turn on screen reader support' : item;
        const there = shortcuts.get(actionKey(action));
        const here = statusKind(status);
        return there === (here === 'gap' ? 'built' : here)
          ? []
          : [`${item}: ${here} here, ${there ?? 'no row'} there`];
      });
    expect(disagreeing).toEqual([]);
  });
});
