import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isCallExpression,
  isIdentifier,
  isObjectLiteralExpression,
  isPropertyAssignment,
  isStringLiteral,
  type Node,
  type SourceFile,
} from 'typescript/unstable/ast';
import { parseSourceFiles } from '@livedoc/source-ast';
import { describe, expect, it } from 'vitest';

// Plan makes no Sheet tabs (docs/specs/029-sheets/plan-links.md "Starts and tours", D515): every start makes a
// spreadsheet and links it through a Spreadsheet slot, so the migration can move the Sheets documents hold without
// new ones arriving behind it. This guard reads the editor's source and the packages it makes Plan tabs from, and
// fails when code makes a Sheet element (`createShape('plan-sheet', …)`, `placeNewSheet(…)`) or a tab of kind
// `sheet` (an object literal with `kind: 'sheet'` and `elements`) outside a spreadsheet's own code.
const REPO = fileURLToPath(new URL('../../../..', import.meta.url));
const ROOTS = ['apps/live', 'packages/templates/src', 'packages/forms/src'];
const NOT_SOURCE_DIRS = new Set([
  'node_modules',
  '.next',
  '.next-dev',
  'out',
  'e2e',
  'coverage',
  '.turbo',
]);

// A spreadsheet's sheets are tabs of kind `sheet`: its own code makes them.
const SPREADSHEET_CODE = /^apps\/live\/lib\/spreadsheet\//;
// Where placeNewSheet is defined.
const DEFINES_PLACE = 'apps/live/lib/sheet-seeds.ts';
// Places that still make a Sheet, each moving in its own change; the list only shrinks.
const STILL_MOVING: Record<string, string> = {
  // The form starters answering into a sheet (plan-links.md "Form responses").
  'packages/templates/src/form-start.ts': 'form starters',
  // The Plan templates' Sheet tabs and companion sheets (docs/specs/029-sheets/templates.md).
  'packages/templates/src/template-builders-plan.ts': 'spreadsheet templates',
};

function sourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (NOT_SOURCE_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) sourceFiles(full, acc);
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$|test-utils|\.d\.ts$/.test(entry))
      acc.push(full);
  }
  return acc;
}

function walk(node: Node, visit: (node: Node) => void): void {
  visit(node);
  node.forEachChild((child) => {
    walk(child, visit);
  });
}

// The object literal's property named `name` (`name: …` or shorthand `name`).
function propertyNamed(o: Node, name: string): Node | undefined {
  if (!isObjectLiteralExpression(o)) return undefined;
  return o.properties.find((p) => {
    const key = (p as { name?: Node }).name;
    return !!key && isIdentifier(key) && key.text === name;
  });
}

/** What `file` makes that is a Sheet element or a Sheet tab. */
function sheetMakers(file: SourceFile, path: string): string[] {
  const out: string[] = [];
  walk(file, (node) => {
    if (isCallExpression(node) && isIdentifier(node.expression)) {
      const [first] = node.arguments;
      if (
        node.expression.text === 'createShape' &&
        first &&
        isStringLiteral(first) &&
        first.text === 'plan-sheet'
      )
        out.push("createShape('plan-sheet')");
      if (node.expression.text === 'placeNewSheet' && path !== DEFINES_PLACE)
        out.push('placeNewSheet');
    }
    if (isObjectLiteralExpression(node) && !SPREADSHEET_CODE.test(path)) {
      const kind = propertyNamed(node, 'kind');
      if (
        kind &&
        isPropertyAssignment(kind) &&
        isStringLiteral(kind.initializer) &&
        kind.initializer.text === 'sheet' &&
        propertyNamed(node, 'elements')
      )
        out.push('Sheet tab');
    }
  });
  return out;
}

// Parsed once, here at collection time: parsing the editor's sources inside the test spent its timeout on a busy CI
// runner (dark-palette.test.ts does the same).
const PATHS = ROOTS.flatMap((root) => sourceFiles(join(REPO, root)));
const PARSED = parseSourceFiles(PATHS);

describe('Plan makes no Sheet tabs', () => {
  it('finds no Sheet element or Sheet tab made outside a spreadsheet’s code', () => {
    const paths = PATHS;
    const files = PARSED;
    const found: Record<string, string[]> = {};
    files.forEach((file, i) => {
      const path = relative(REPO, paths[i]!);
      const made = sheetMakers(file, path);
      if (made.length > 0) found[path] = made;
    });
    expect(Object.keys(found).sort()).toEqual(Object.keys(STILL_MOVING).sort());
  });

  it('catches each way of making one, and leaves a spreadsheet’s sheet tab alone', () => {
    const dir = mkdtempSync(join(tmpdir(), 'no-sheet-tabs-'));
    const fixture = join(dir, 'fixture.ts');
    writeFileSync(
      fixture,
      [
        "const a = createShape('plan-sheet', 0, 0);",
        "const b = createShape('plan-board', 0, 0);",
        'const c = placeNewSheet({});',
        "const d = { id: 't', name: 'S', kind: 'sheet', elements: [] };",
        "const e = { kind: 'sheet', step: 1 };",
      ].join('\n'),
    );
    try {
      const [file] = parseSourceFiles([fixture]);
      expect(sheetMakers(file!, 'apps/live/x.ts')).toEqual([
        "createShape('plan-sheet')",
        'placeNewSheet',
        'Sheet tab',
      ]);
      expect(sheetMakers(file!, 'apps/live/lib/spreadsheet/x.ts')).toEqual([
        "createShape('plan-sheet')",
        'placeNewSheet',
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
