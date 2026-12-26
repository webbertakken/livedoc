import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// docs/specs/016-platform/deployment.md "Toolchain": before 26.15.1, `process.exit()` can wait for ever on one of
// Node's own threads (nodejs/node#67596), and a runner brings a Node of its own that a bare `26` settles for.
const EXIT_ENDS_FROM = [26, 15, 1];

const dir = fileURLToPath(new URL('../../../.github/', import.meta.url));
const asked = readdirSync(dir, { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.ya?ml$/.test(file))
  .flatMap((file) =>
    [...readFileSync(`${dir}${file}`, 'utf8').matchAll(/^\s*node-version:\s*(.+?)\s*$/gm)].map(
      ([, version]) => ({ file, version: version! }),
    ),
  );

/** The oldest Node a range `^<major>.<minor>.<patch>` takes; null for any other way of asking. */
const oldestOf = (range: string): number[] | null =>
  /^\^(\d+)\.(\d+)\.(\d+)$/.exec(range)?.slice(1).map(Number) ?? null;

const isBefore = (a: number[], b: number[]): boolean => {
  const at = a.findIndex((part, i) => part !== b[i]);
  return at !== -1 && a[at]! < b[at]!;
};

describe('the Node a workflow asks for', () => {
  it('finds the workflows’ Node versions', () => {
    expect(asked.length).toBeGreaterThan(0);
  });

  it('is the same everywhere', () => {
    expect([...new Set(asked.map(({ version }) => version))]).toHaveLength(1);
  });

  it.each(asked)('$file asks for one whose process.exit() ends: $version', ({ version }) => {
    const oldest = oldestOf(version);
    expect(oldest).not.toBeNull();
    expect(isBefore(oldest!, EXIT_ENDS_FROM)).toBe(false);
  });
});
