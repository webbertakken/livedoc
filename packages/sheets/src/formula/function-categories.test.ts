import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FUNCTION_CATEGORIES, FUNCTION_CATEGORY } from './function-categories';
import { FUNCTION_NAMES } from './registry';

// The catalogue's built rows (formulas.md "Function catalogue"): name and category, whatever the status says after
// "built" (the card functions are "built; kept (C6)").
function builtRows(): Record<string, string> {
  const spec = readFileSync(
    new URL('../../../../docs/specs/029-sheets/formulas.md', import.meta.url),
    'utf8',
  );
  const out: Record<string, string> = {};
  for (const line of spec.split('\n')) {
    const m = /^\| `([A-Z][A-Z0-9._]*)`\s*\| ([A-Za-z][\w ]*?)\s*\|.*\| built[^|]*\|$/.exec(line);
    if (m) out[m[1]!] = m[2]!;
  }
  return out;
}

describe('FUNCTION_CATEGORY', () => {
  it("names each built row's category as the function catalogue does", () => {
    expect(FUNCTION_CATEGORY).toEqual(builtRows());
  });

  it('covers every function the registry answers, and nothing else', () => {
    expect(Object.keys(FUNCTION_CATEGORY).sort()).toEqual([...FUNCTION_NAMES].sort());
  });

  it('uses only the listed categories, each at least once', () => {
    const used = new Set(Object.values(FUNCTION_CATEGORY));
    expect([...used].every((c) => FUNCTION_CATEGORIES.includes(c))).toBe(true);
    expect(FUNCTION_CATEGORIES.filter((c) => !used.has(c))).toEqual([]);
  });
});
