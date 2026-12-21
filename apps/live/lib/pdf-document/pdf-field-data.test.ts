// docs/specs/035-pdf-documents/fields.md "Exporting field data", "Importing field data": each field once but buttons,
// signature and picture fields, its value as shown now; a value set only where the person may fill the field and it
// takes the value, the rest skipped by name; what the import says.
import { describe, expect, it } from 'vitest';
import { FieldBehaviour, type FieldValue, type PageField } from '@livedoc/pdf-documents';
import { fieldDataEntries, importedFieldsCopy, valuesToImport } from './pdf-field-data';

const field = (name: string, rest: Partial<PageField> = {}): PageField => ({
  name,
  type: 'text',
  rect: [0, 0, 10, 10],
  value: '',
  on: null,
  onValue: '',
  options: [],
  label: '',
  readOnly: false,
  required: false,
  hidden: false,
  visibility: 'visible',
  id: null,
  multiline: false,
  comb: false,
  maxLength: 0,
  password: false,
  severalChoices: false,
  signed: false,
  ownValue: false,
  behaviour: FieldBehaviour.none(),
  ...rest,
});
const options = (...labels: string[]) => labels.map((label) => ({ label, chosen: false }));

const PAGES: readonly (readonly PageField[])[] = [
  [
    field('name', { value: 'Ada' }),
    field('agree', { type: 'tick-box', onValue: 'Yes', on: false }),
    field('size', { type: 'radio', onValue: 'Small', on: false }),
    field('size', { type: 'radio', onValue: 'Large', on: false }),
    field('ref', { readOnly: true, value: 'R-1' }),
  ],
  [
    field('country', { type: 'dropdown', options: options('Norway', 'Peru') }),
    field('languages', { type: 'list', options: options('en', 'nl'), severalChoices: true }),
    field('photo', { type: 'picture' }),
    field('sign', { type: 'signature' }),
    field('send', { type: 'button' }),
    field('postcode', { maxLength: 6 }),
  ],
];
const by = (name: string, value: FieldValue['value']): [string, FieldValue] => [
  name,
  { field: name, value, by: 'Ada', at: 1 },
];

describe('fieldDataEntries', () => {
  it('writes each field once, as shown now, but buttons, signature and picture fields', () => {
    const filled = new Map([by('name', 'Grace'), by('size', 'Large')]);
    expect(fieldDataEntries(PAGES, filled)).toEqual([
      { name: 'name', value: 'Grace' },
      { name: 'agree', value: 'Off', asName: true },
      { name: 'size', value: 'Large', asName: true },
      { name: 'ref', value: 'R-1' },
      { name: 'country', value: '' },
      { name: 'languages', value: [] },
      { name: 'postcode', value: '' },
    ]);
  });
});

describe('valuesToImport', () => {
  it('sets each value a fillable field takes, and skips the rest by name', () => {
    const { set, skipped } = valuesToImport(PAGES, new Map(), [
      { name: 'name', value: 'Grace' },
      { name: 'agree', value: 'Yes' },
      { name: 'size', value: 'Large' },
      { name: 'country', value: 'Peru' },
      { name: 'languages', value: ['nl', 'en'] },
      { name: 'ref', value: 'R-2' },
      { name: 'missing', value: 'x' },
      { name: 'country', value: 'Chile' },
      { name: 'postcode', value: '1234567' },
      { name: 'agree', value: 'Maybe' },
      { name: 'sign', value: 'Ada' },
    ]);
    expect(set.map(({ field, value }) => [field.name, value])).toEqual([
      ['name', 'Grace'],
      ['agree', 'Yes'],
      ['size', 'Large'],
      ['country', 'Peru'],
      ['languages', ['nl', 'en']],
    ]);
    expect(skipped).toEqual(['ref', 'missing', 'country', 'postcode', 'agree', 'sign']);
  });

  it('sends no value the field shows already', () => {
    const { set, skipped } = valuesToImport(PAGES, new Map([by('country', 'Peru')]), [
      { name: 'name', value: 'Ada' },
      { name: 'country', value: 'Peru' },
      { name: 'agree', value: 'Off' },
    ]);
    expect(set).toEqual([]);
    expect(skipped).toEqual([]);
  });

  it('holds a text value as typed values are held, refusing what its checks refuse', () => {
    const number = field('qty', {
      behaviour: { ...FieldBehaviour.none(), check: { kind: 'number', sepStyle: 0 } },
    });
    const { set, skipped } = valuesToImport([[number]], new Map(), [
      { name: 'qty', value: 'many' },
    ]);
    expect(set).toEqual([]);
    expect(skipped).toEqual(['qty']);
  });
});

describe('importedFieldsCopy', () => {
  it('says how many were set, and names at most three skipped', () => {
    expect(importedFieldsCopy(1, [])).toBe('1 value imported.');
    expect(importedFieldsCopy(3, ['name'])).toBe('3 values imported. Skipped: name.');
    expect(importedFieldsCopy(0, ['name', 'email'])).toBe(
      '0 values imported. Skipped: name and email.',
    );
    expect(importedFieldsCopy(2, ['a', 'b', 'c', 'd', 'e'])).toBe(
      '2 values imported. Skipped: a, b, c and 2 more.',
    );
  });
});
