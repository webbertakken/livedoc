import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createArrow, createShape, createSticky, createText, type Element } from './index';
import { elementValidationIssue } from './validate';
import { migrateIncomingElements } from './stored-tab';

// Every optional number an element type declares is held to being one (docs/specs/006-document/document-structure.md
// "Styles have their types"): a new field that nobody added to STYLE_TYPES fails here.

const read = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');

/** The top-level `name?: number` fields of a file's element types. */
const numberFieldsOf = (source: string) =>
  [...source.matchAll(/^export type \w+Element = \{\n([\s\S]*?)^\};/gm)].flatMap(([, body]) =>
    [...body!.matchAll(/^ {2}(\w+)\?: number;/gm)].map(([, field]) => field!),
  );

const FIELDS = [
  ...new Set([
    ...numberFieldsOf(read('./element-types.ts')),
    ...numberFieldsOf(read('./arrow-types.ts')),
  ]),
];
const HOSTS: Element[] = [
  createShape('square', 0, 0),
  createText(0, 0),
  createSticky(0, 0),
  createArrow(0, 0, 10, 10),
];
const holding = (host: Element, field: string, value: unknown): Element => ({
  ...host,
  [field]: value,
});

describe('number fields of an element', () => {
  it('reads the declared fields', () => {
    expect(FIELDS).toEqual(
      expect.arrayContaining(['strokeWidth', 'opacity', 'textArc', 'progress']),
    );
  });

  // A box's stroke width is a named weight; an arrow's is the number.
  const hostsOf = (field: string) =>
    field === 'strokeWidth' ? HOSTS.filter((host) => host.type === 'arrow') : HOSTS;

  it.each(FIELDS)('refuses text in %s', (field) => {
    for (const host of hostsOf(field))
      expect(elementValidationIssue(holding(host, field, '2')), host.type).toMatchObject({ field });
  });

  it.each([...FIELDS, 'fontWeight'])('settles text in %s on the way in', (field) => {
    for (const host of hostsOf(field)) {
      const [settled] = migrateIncomingElements([holding(host, field, '2')]);

      expect(settled).not.toHaveProperty(field);
      expect(elementValidationIssue(settled)).toBeNull();
    }
  });
});
