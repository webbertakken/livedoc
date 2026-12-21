// building-fields.md "Properties": Options; a dropdown's or a list's options are 1 to 5,000, each named 1 to 255
// characters and its own, written on every box built with its name with the default, stored values unset where none.
import { describe, expect, it } from 'vitest';
import { PageName, type BuiltField } from '@livedoc/pdf-documents';
import { CHOICES_COPY, choicesChanges, choicesRefusal } from './pdf-field-choices';

const dropdown = (top: number, more: Partial<BuiltField> = {}): BuiltField =>
  ({
    type: 'dropdown',
    name: 'Fruit',
    page: PageName.ofObject(1),
    rect: [72, top - 22, 216, top],
    added: 1,
    options: ['Pear'],
    ...more,
  }) as BuiltField;

describe('a dropdown’s options written', () => {
  it('refuses none, an empty or long name, a name twice, or a long value', () => {
    for (const choices of [
      [],
      [{ text: '', value: '' }],
      [{ text: 'x'.repeat(256), value: 'x' }],
      [
        { text: 'A', value: 'A' },
        { text: 'A', value: 'B' },
      ],
      [{ text: 'A', value: 'x'.repeat(256) }],
    ])
      expect(choicesRefusal(choices)).toBe(CHOICES_COPY);
    expect(choicesRefusal([{ text: 'A', value: 'a' }])).toBeNull();
  });

  it('writes them on every box of the field, a value like its name kept as none', () => {
    const built = new Map([
      ['n:a', dropdown(700)],
      ['n:b', dropdown(600, { optionValues: ['p'] })],
      ['n:c', { ...dropdown(500), name: 'Other' }],
    ]);
    const changes = choicesChanges(
      'n:a',
      built.get('n:a')!,
      [
        { text: 'Pear', value: 'Pear' },
        { text: 'Fig', value: 'F' },
      ],
      'Fig',
      built,
    );
    expect(changes.map((change) => change.id)).toEqual(['n:a', 'n:b']);
    expect(changes[0]).toEqual({
      root: 'fields',
      id: 'n:a',
      set: { defaultOption: 'Fig', options: ['Pear', 'Fig'], optionValues: ['', 'F'] },
      unset: [],
    });
  });

  it('unsets the stored values where every one is its name, and a default no longer offered', () => {
    const built = new Map([['n:a', dropdown(700, { optionValues: ['p'], defaultOption: 'Pear' })]]);
    const [change] = choicesChanges(
      'n:a',
      built.get('n:a')!,
      [{ text: 'Fig', value: 'Fig' }],
      'Pear',
      built,
    );
    expect(change).toEqual({
      root: 'fields',
      id: 'n:a',
      set: { options: ['Fig'] },
      unset: ['defaultOption', 'optionValues'],
    });
  });
});
