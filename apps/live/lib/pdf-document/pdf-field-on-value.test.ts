// building-fields.md "Properties": Options; an on value or option is 1 to 255 characters and never "Off"; a value
// filled as the old one moves to the new one where no other box of the field stands for the old.
import { describe, expect, it } from 'vitest';
import { FieldValue, PageName, type BuiltField } from '@livedoc/pdf-documents';
import { ON_VALUE_COPY, onValueChanges } from './pdf-field-on-value';

const box = (option: string, top = 700): Extract<BuiltField, { option: string }> => ({
  type: 'radio',
  name: 'Pay',
  page: PageName.ofObject(1),
  rect: [72, top - 14, 86, top],
  added: 1,
  option,
});
const filled = FieldValue.parse({ field: 'Pay', value: 'Card', by: 'Ada', at: 1 })!;

describe('an on value typed', () => {
  it('refuses one empty, too long or Off, and does nothing unchanged', () => {
    const built = new Map([['n:a', box('Card')]]);
    for (const typed of ['', 'Off', 'x'.repeat(256)])
      expect(onValueChanges([], 'n:a', box('Card'), typed, built)).toEqual({
        kind: 'refused',
        copy: ON_VALUE_COPY,
      });
    expect(onValueChanges([], 'n:a', box('Card'), 'Card', built)).toEqual({ kind: 'unchanged' });
  });

  it('moves a value filled as the old one with it', () => {
    const built = new Map([['n:a', box('Card')]]);
    const check = onValueChanges([filled], 'n:a', box('Card'), 'Debit card', built);
    expect(check.kind === 'changes' && check.changes).toEqual([
      { root: 'fields', id: 'n:a', set: { option: 'Debit card' }, unset: [] },
      expect.objectContaining({ root: 'fieldValues', id: 'Pay' }),
    ]);
  });

  it('leaves the value where another box still stands for it', () => {
    const built = new Map([
      ['n:a', box('Card')],
      ['n:b', box('Card', 600)],
    ]);
    const check = onValueChanges([filled], 'n:a', box('Card'), 'Cash', built);
    expect(check.kind === 'changes' && check.changes).toHaveLength(1);
  });
});
