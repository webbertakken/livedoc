import { describe, expect, it } from 'vitest';
import { FieldBehaviour, type PageField } from '@livedoc/pdf-documents';
import { firstStopFrom, isFillable, fieldStops, stepFrom } from './pdf-field-tabbing';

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
const radio = (onValue: string) => field('size', { type: 'radio', onValue, on: false });

// Two pages: the first a name, a read-only reference, a radio group of two and a hidden field; the second none; the
// third a signature field, a password and an email.
const pages: readonly (readonly PageField[])[] = [
  [
    field('name'),
    field('ref', { readOnly: true }),
    radio('Small'),
    radio('Large'),
    field('secret', { hidden: true }),
  ],
  [],
  [field('sign', { type: 'signature' }), field('pin', { password: true }), field('email')],
];
const stops = fieldStops(pages);

describe('isFillable', () => {
  // fields.md "Filling": a control a person fills is shown, not read-only, nor a password, button or signature.
  it('takes only the fields a person fills', () => {
    expect(isFillable(field('a'))).toBe(true);
    expect(isFillable(field('a', { readOnly: true }))).toBe(false);
    expect(isFillable(field('a', { hidden: true }))).toBe(false);
    expect(isFillable(field('a', { password: true }))).toBe(false);
    expect(isFillable(field('a', { type: 'button' }))).toBe(false);
    expect(isFillable(field('a', { type: 'signature' }))).toBe(false);
  });
});

describe('fieldStops', () => {
  // "Tab order": pages follow one another; a radio group is one stop; read-only fields take no place in it.
  it('lists the fillable places, page after page, a radio group once', () => {
    expect(stops).toEqual([
      { page: 0, at: 0, name: 'name', group: false },
      { page: 0, at: 2, name: 'size', group: true },
      { page: 2, at: 2, name: 'email', group: false },
    ]);
  });
});

describe('stepFrom', () => {
  it('moves to the next stop, across pages, and back', () => {
    expect(stepFrom(stops, { page: 0, at: 2, name: 'size' }, false)).toEqual(stops[2]);
    expect(stepFrom(stops, { page: 2, at: 2, name: 'email' }, true)).toEqual(stops[1]);
  });

  it('moves from any button of a radio group as from the group', () => {
    expect(stepFrom(stops, { page: 0, at: 3, name: 'size' }, false)).toEqual(stops[2]);
    expect(stepFrom(stops, { page: 0, at: 3, name: 'size' }, true)).toEqual(stops[0]);
  });

  // "Tab on the last field and ⇧Tab on the first leave the fields as the page's own keys do": never a trap.
  it('answers none past either end', () => {
    expect(stepFrom(stops, { page: 2, at: 2, name: 'email' }, false)).toBeNull();
    expect(stepFrom(stops, { page: 0, at: 0, name: 'name' }, true)).toBeNull();
  });

  it('answers none from a place that is no stop', () => {
    expect(stepFrom(stops, { page: 0, at: 1, name: 'ref' }, false)).toBeNull();
  });
});

describe('firstStopFrom', () => {
  // "Next field puts the keys in the first field from the page in view on".
  it('answers the first stop on or after a page, none past the last', () => {
    expect(firstStopFrom(stops, 0)).toEqual(stops[0]);
    expect(firstStopFrom(stops, 1)).toEqual(stops[2]);
    expect(firstStopFrom(stops, 3)).toBeNull();
  });
});
