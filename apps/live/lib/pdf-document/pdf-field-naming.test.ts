// docs/specs/035-pdf-documents/building-fields.md "Properties": Name. A name malformed or another type's is refused, a
// date field and a text field being other types; the same type's asks to join, but for the types written one box each.
import { describe, expect, it } from 'vitest';
import { PageName, PDF_FIELD_NAME_MAX_CHARS, type BuiltField } from '@livedoc/pdf-documents';
import { pageField } from '@/lib/testing/page-field';
import {
  NAME_MALFORMED_COPY,
  checkName,
  fileOwnFields,
  isBuiltShown,
  isShownTwice,
  takenCopy,
  typeQuestion,
} from './pdf-field-naming';

const page = PageName.ofObject(4);
const other = PageName.ofObject(9);
const box = (name: string, type: BuiltField['type'] = 'text'): BuiltField =>
  ({ type, name, page, rect: [72, 700, 216, 722], added: 1 }) as BuiltField;

const built = new Map<string, BuiltField>([
  ['n:a', box('Text 1')],
  ['n:b', box('Agree', 'tick-box')],
  ['n:c', box('Name')],
  ['n:d', box('Photo', 'picture')],
  ['n:e', box('Other photo', 'picture')],
  ['n:f', box('When', 'date')],
]);
const fileOwn = [
  { name: 'applicant', type: 'text' },
  { name: 'Total', type: 'tick-box' },
] as const;

describe('a name typed for a built field', () => {
  it('changes nothing as it was', () => {
    expect(checkName('Text 1', 'n:a', built, fileOwn)).toEqual({ kind: 'unchanged' });
    expect(checkName('x', 'n:gone', built, fileOwn)).toEqual({ kind: 'unchanged' });
  });

  it('is refused empty, too long or with an empty part between dots', () => {
    for (const typed of ['', 'a..b', '.a', 'b.', 'x'.repeat(PDF_FIELD_NAME_MAX_CHARS + 1)])
      expect(checkName(typed, 'n:a', built, fileOwn)).toEqual({
        kind: 'malformed',
        copy: NAME_MALFORMED_COPY,
      });
  });

  it('is refused where a field of another type holds it, the file’s or one built', () => {
    expect(checkName('Total', 'n:a', built, fileOwn)).toEqual({
      kind: 'taken',
      copy: '‘Total’ is already a tick box. Choose another name.',
    });
    expect(checkName('When', 'n:a', built, fileOwn)).toEqual({
      kind: 'taken',
      copy: takenCopy('When', 'date'),
    });
  });

  it('asks to join a field of its type, built or the file’s', () => {
    expect(checkName('Name', 'n:a', built, fileOwn)).toEqual({ kind: 'join', with: 'n:c' });
    expect(checkName('applicant', 'n:a', built, fileOwn)).toEqual({ kind: 'join', with: null });
  });

  it('is refused for a type written one box a field, even its own type’s name', () => {
    expect(checkName('Other photo', 'n:d', built, fileOwn)).toEqual({
      kind: 'taken',
      copy: '‘Other photo’ is already a picture field. Choose another name.',
    });
  });

  it('is free where nothing holds it', () => {
    expect(checkName('applicant.city', 'n:a', built, fileOwn)).toEqual({ kind: 'free' });
  });
});

describe('the file’s own fields', () => {
  it('are every page’s as read, those built here set apart by name and box', () => {
    const read = [
      [
        pageField({ name: 'Text 1', rect: [72, 700, 216, 722] }),
        pageField({ name: 'Text 1', rect: [72, 100, 216, 122] }),
      ],
      [pageField({ name: 'Total', type: 'tick-box', rect: [72, 700, 216, 722] })],
    ];
    expect(fileOwnFields(read, [{ name: page }, { name: other }], built)).toEqual([
      { name: 'Text 1', type: 'text' },
      { name: 'Total', type: 'tick-box' },
    ]);
    expect(fileOwnFields(null, [], built)).toEqual([]);
    expect(isBuiltShown(read[0]![0]!, [box('Text 1')])).toBe(true);
  });
});

describe('a type changed', () => {
  it('is asked of a field by its name and the type', () => {
    expect(typeQuestion('Name', 'date')).toBe('Make ‘Name’ a date field?');
  });

  it('is kept by a field shown in two places, built or the file’s', () => {
    expect(isShownTwice('n:a', built, fileOwn)).toBe(false);
    expect(isShownTwice('n:a', new Map([...built, ['n:z', box('Text 1')]]), fileOwn)).toBe(true);
    expect(isShownTwice('n:a', built, [{ name: 'Text 1', type: 'text' }])).toBe(true);
  });
});
