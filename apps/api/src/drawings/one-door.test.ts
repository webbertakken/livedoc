// The api draws through one door (docs/specs/006-document/document-snapshots.md "A drawing has an end"): the shared
// renderer has no limit of its own, so a route that called it straight would draw without an end.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = path.resolve(import.meta.dirname, '..');
const DOOR = path.join('drawings', 'draw-on-server.ts');

describe('drawing in the api', () => {
  it('reaches the shared renderer through draw-on-server alone', () => {
    const callers = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
      .filter((file) => readFileSync(path.join(SRC, file), 'utf8').includes('renderElementsToSvg'));
    expect(callers).toEqual([DOOR]);
  });
});
