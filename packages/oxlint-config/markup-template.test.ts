import { beforeAll, describe, expect, it } from 'vitest';
import { findingsOf, lintFixtures, type Finding } from './lint-fixtures';

// A value in a quoted attribute goes through the `markup` tag
// (docs/specs/003-system-architecture/linting.md, `livedoc/no-untagged-markup`).
const RULE = 'livedoc(no-untagged-markup)';
const TAG = "import { markup } from '@livedoc/icons/markup-tag';\n";
const of = (expression: string) =>
  `export const draw = (x: number, name: string) => ${expression};\n`;

const FIXTURES = {
  'element.ts': of('`<line x1="${x}"/>`'),
  'single-quotes.ts': of("`<line x1='${x}'/>`"),
  'attributes.ts': of('` stroke="${name}" stroke-width="${x}"`'),
  'first-attribute.ts': of('`x="${x}" fill="none"`'),
  'nested.ts': TAG + of('markup`<g>${x > 1 ? ` fill="${name}"` : \'\'}</g>`'),
  'joined.ts': of("'<line x1=\"' + x + '\"/>'"),
  'split.ts': TAG + of('markup`<path d="M${x} ` + `${x}"/>`'),
  'tagged.ts': TAG + of('markup`<line x1="${x}"/>`'),
  'selector.ts': of('`[data-id="${name}"] a[href="${x}"]`'),
  'header.ts': of('`attachment; filename="${name}"; size=${x}`'),
  'pattern.ts': of('String.raw`\\bwidth="${x}${name}"`'),
  'content.ts': of('`<title>${name} ${x}</title>`'),
  'drawing.test.ts': of('`<line x1="${x}"/>`'),
};

let findings: Finding[];
beforeAll(() => {
  findings = lintFixtures(FIXTURES);
});

const errors = (file: keyof typeof FIXTURES) => findingsOf(findings, file, RULE);

describe('untagged markup rule', () => {
  it.each([
    'element.ts',
    'single-quotes.ts',
    'attributes.ts',
    'first-attribute.ts',
    'nested.ts',
  ] as const)('rejects a value written in an attribute without the tag: %s', (file) => {
    expect(errors(file).map((f) => f.message)).toEqual([expect.stringMatching(/`markup` tag/)]);
  });

  it.each(['joined.ts', 'split.ts'] as const)('rejects an attribute left open: %s', (file) => {
    expect(errors(file).map((f) => f.message)).toContainEqual(
      expect.stringMatching(/Close an attribute/),
    );
  });

  it.each([
    'tagged.ts',
    'selector.ts',
    'header.ts',
    'pattern.ts',
    'content.ts',
    'drawing.test.ts',
  ] as const)('leaves %s alone', (file) => {
    expect(errors(file)).toEqual([]);
  });
});
