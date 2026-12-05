import { beforeAll, describe, expect, it } from 'vitest';
import { findingsOf, lintFixtures, type Finding } from './lint-fixtures';

// A list in a Map grown by copying it is rejected: n adds cost n²/2 copies
// (docs/specs/003-system-architecture/linting.md, `livedoc/no-copying-append`).
const RULE = 'livedoc(no-copying-append)';
const MAP = 'const m = new Map<string, number[]>();';

const FIXTURES = {
  'nullish.ts': `${MAP}\nexport const add = (k: string, x: number) => m.set(k, [...(m.get(k) ?? []), x]);\n`,
  'or.ts': `${MAP}\nexport const add = (k: string, x: number) => m.set(k, [...(m.get(k) || []), x]);\n`,
  'many.ts': `${MAP}\nexport const add = (k: string, xs: number[]) => m.set(k, [...(m.get(k) ?? []), ...xs]);\n`,
  'push.ts': `${MAP}\nexport function add(k: string, x: number) {\n  const list = m.get(k);\n  if (list) list.push(x);\n  else m.set(k, [x]);\n}\n`,
  'fresh.ts': `${MAP}\nexport const put = (k: string, xs: number[]) => m.set(k, [...xs, 1]);\n`,
};

let findings: Finding[];
beforeAll(() => {
  findings = lintFixtures(FIXTURES);
});

const errors = (file: keyof typeof FIXTURES) => findingsOf(findings, file, RULE);

describe('copying append rule', () => {
  it('rejects a list copied to add one item', () => {
    const found = errors('nullish.ts');
    expect(found).toHaveLength(1);
    expect(found[0]?.message).toMatch(/push/);
  });

  it('rejects the `||` form and a copy adding several items', () => {
    expect(errors('or.ts')).toHaveLength(1);
    expect(errors('many.ts')).toHaveLength(1);
  });

  it('leaves a push and a fresh list alone', () => {
    expect(errors('push.ts')).toEqual([]);
    expect(errors('fresh.ts')).toEqual([]);
  });
});
